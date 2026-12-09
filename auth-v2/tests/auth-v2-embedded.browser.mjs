import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// Guard the real host handoff's pre-linked trainee path: an already matching
// auth_user_id must bypass the account-link PATCH entirely.
const hostHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const traineeAuthStart = hostHtml.indexOf("async function setupTraineeAuth(user)");
assert.notEqual(traineeAuthStart, -1, "host trainee auth handler must exist");
const traineeAuthEnd = hostHtml.indexOf("\n  }", traineeAuthStart);
assert.notEqual(traineeAuthEnd, -1, "host trainee auth handler must have a closing boundary");
const traineeAuthSource = hostHtml.slice(traineeAuthStart, traineeAuthEnd);
const prelinkedGuard = traineeAuthSource.indexOf(
  "if(String(c.auth_user_id||'')!==String(user.id))"
);
const accountLinkPatch = traineeAuthSource.indexOf(
  "sbWrite(`/trainees?id=eq.${encodeURIComponent(c.id)}`,'PATCH'"
);
assert.ok(prelinkedGuard >= 0, "pre-linked trainee identity guard must exist");
assert.ok(accountLinkPatch > prelinkedGuard,
  "trainee account-link PATCH must remain behind the auth_user_id mismatch guard");
console.log("PASS: pre-linked trainee account path is guarded against an unnecessary PATCH.");
const mime = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".woff": "font/woff", ".woff2": "font/woff2",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
};
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  const file = path.resolve(root, "." + pathname);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end("Not found"); return;
  }
  res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ headless: true });
try {
  for (const viewport of [{ width: 375, height: 812 }, { width: 1365, height: 900 }]) {
    const context = await browser.newContext({ viewport });
    await context.addInitScript(() => {
      const firstPaintObserver = new MutationObserver(() => {
        const screen = document.getElementById("authScreen");
        if (screen && window.__sehAuthFirstPaintVisibility === undefined) {
          window.__sehAuthFirstPaintVisibility = getComputedStyle(screen).visibility;
        }
      });
      firstPaintObserver.observe(document, { childList: true, subtree: true });
      const state = { calls: [], session: null, role: null };
      const auth = {
        async signInWithPassword(input) {
          state.calls.push({ method: "signInWithPassword", input });
          const isTrainee = String(input.email || "").startsWith("trainee.");
          state.role = isTrainee ? "trainee" : "coach";
          const user = { id: isTrainee ? "test-trainee-user" : "test-coach-user", email: input.email || null };
          state.session = { user, access_token: "mock-access-token", refresh_token: "mock-refresh-token" };
          return { data: { user, session: state.session }, error: null };
        },
        async setSession(session) {
          state.calls.push({ method: "setSession" });
          state.session = { ...state.session, ...session };
          return { data: { session: state.session }, error: null };
        },
        async getSession() {
          state.calls.push({ method: "getSession" });
          return { data: { session: state.session }, error: null };
        },
        async signOut() {
          state.calls.push({ method: "signOut" });
          state.session = null;
          return { data: {}, error: null };
        },
      };
      window.__authV2TestState = state;
      window.AUTH_SUPABASE = {
        auth,
        from(table) {
          state.calls.push({ method: "from", table });
          return {
            select() { return this; },
            eq() { return this; },
            async maybeSingle() {
              return { data: { role: state.role }, error: null };
            },
          };
        },
      };
      window.finishLogin = async user => {
        state.calls.push({ method: "finishLogin", userId: user.id });
        const screen = document.getElementById("authScreen");
        const bar = document.getElementById("authUserBar");
        const label = document.getElementById("authUserText");
        if (screen) screen.style.display = "none";
        if (document.body) document.body.classList.remove("locked");
        if (bar) bar.style.display = "block";
        if (label) label.textContent = state.role === "trainee" ? "شاگرد آزمایشی" : "مربی آزمایشی";
      };
    });

    const page = await context.newPage();
    const diagnostics = { pageErrors: [], consoleErrors: [], externalRequests: [] };
    page.on("pageerror", e => diagnostics.pageErrors.push({ message: e.message, stack: e.stack || "" }));
    page.on("console", m => { if (m.type() === "error") diagnostics.consoleErrors.push(m.text()); });
    page.on("request", r => { if (!r.url().startsWith(base)) diagnostics.externalRequests.push(r.url()); });
    await page.route("https://**/*", route => route.abort());
    await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
    assert.equal(await page.evaluate(() => window.__sehAuthFirstPaintVisibility), "hidden",
      "legacy auth card must remain hidden before the Auth V2 module mounts");
    await page.waitForFunction(() => {
      const host = document.getElementById("seh-auth-v2-host");
      return !!host && host.dataset.sehReady !== "fallback" &&
        host.style.visibility === "visible" && !!host.shadowRoot?.querySelector("button");
    }, { timeout: 20000 });

    const installAuthStub = async (scenario = "success") => page.evaluate(scenario => {
      const state = { calls: [], session: null, role: null, scenario };
      window.__authV2TestState = state;
      window.AUTH_SUPABASE = {
        auth: {
          async signInWithPassword(input) {
            state.calls.push({ method: "signInWithPassword", input });
            if (state.scenario === "invalid-credentials" ||
                (state.scenario === "legacy-phone" && input.email)) {
              return { data: { user: null, session: null }, error: { message: "Invalid login credentials" } };
            }
            const isTrainee = String(input.email || "").startsWith("trainee.") || !!input.phone;
            state.role = state.scenario === "wrong-role" ? "coach" : (isTrainee ? "trainee" : "coach");
            const user = { id: isTrainee ? "test-trainee-user" : "test-coach-user",
              email: input.email || null, ...(input.phone ? { phone: input.phone } : {}) };
            state.session = { user, access_token: "mock-access-token", refresh_token: "mock-refresh-token" };
            return { data: { user, session: state.session }, error: null };
          },
          async setSession(session) {
            state.calls.push({ method: "setSession" });
            if (state.scenario === "session-failure") {
              return { data: { session: null }, error: { message: "mock session persistence failure" } };
            }
            state.session = { ...state.session, ...session };
            return { data: { session: state.session }, error: null };
          },
          async getSession() {
            state.calls.push({ method: "getSession" });
            return { data: { session: state.session }, error: null };
          },
          async signOut() {
            state.calls.push({ method: "signOut" });
            state.session = null;
            return { data: {}, error: null };
          },
        },
        from(table) {
          state.calls.push({ method: "from", table });
          return { select() { return this; }, eq() { return this; },
            async maybeSingle() { return { data: { role: state.role }, error: null }; } };
        },
      };
      window.finishLogin = async user => {
        state.calls.push({ method: "finishLogin", userId: user.id });
        const screen = document.getElementById("authScreen");
        const bar = document.getElementById("authUserBar");
        const label = document.getElementById("authUserText");
        if (screen) screen.style.display = "none";
        document.body.classList.remove("locked");
        if (bar) bar.style.display = "block";
        if (label) label.textContent = state.role === "trainee" ? "شاگرد آزمایشی" : "مربی آزمایشی";
      };
    }, scenario);
    const runTraineeFailureScenario = async (scenario, expectedText, expectedSignIns) => {
      await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const h = document.getElementById("seh-auth-v2-host");
        return !!h && h.dataset.sehReady !== "fallback" && h.style.visibility === "visible" &&
          !!h.shadowRoot?.querySelector("button");
      }, { timeout: 20000 });
      await installAuthStub(scenario);
      const h = page.locator("#seh-auth-v2-host");
      await h.getByRole("button", { name: /ورود شاگردان/ }).first().click();
      await h.locator('input[type="tel"]').fill("09121234567");
      await h.locator('input[type="password"]').fill("test-password-123");
      await h.getByRole("button", { name: "ورود", exact: true }).click();
      if (scenario === "legacy-phone") {
        await page.waitForFunction(() => document.getElementById("authScreen")?.style.display === "none",
          { timeout: 10000 });
      } else {
        await h.getByRole("alert").waitFor({ timeout: 10000 });
        const alertText = await h.getByRole("alert").innerText();
        assert.ok(alertText.includes(expectedText), scenario + ": expected localized error text, got: " + alertText);
      }
      const calls = await page.evaluate(() => window.__authV2TestState.calls);
      assert.equal(calls.filter(x => x.method === "signInWithPassword").length, expectedSignIns,
        scenario + ": unexpected sign-in attempt count");
      if (scenario !== "legacy-phone") {
        assert.notEqual(await page.locator("#authScreen").evaluate(el => getComputedStyle(el).display), "none",
          scenario + ": failed login must keep the app login screen visible");
      }
      return calls;
    };
    await installAuthStub();
    const host = page.locator("#seh-auth-v2-host");
    assert.equal(await host.isVisible(), true, "Auth V2 host must be visible");
    assert.equal(await page.locator("#authScreen .auth-card").count(), 0,
      "legacy visible auth card must be removed after V2 mounts");
    assert.equal(await page.locator("#authScreen #traineeLoginBox").count(), 0,
      "legacy visible trainee login must be removed after V2 mounts");

    await host.getByRole("button", { name: /ورود شاگردان/ }).first().click();
    await host.getByRole("heading", { name: "ورود شاگردان" }).waitFor();
    assert.equal(await host.locator('input[type="tel"]').count(), 1);
    assert.equal(await host.locator('input[type="password"]').count(), 1);
    await host.getByRole("button", { name: "ورود", exact: true }).click();
    await host.getByRole("alert").first().waitFor();
    assert.ok((await host.getByRole("alert").first().innerText()).trim().length > 0,
      "empty trainee submission must show validation feedback");

    await host.locator('input[type="tel"]').fill("09121234567");
    await host.locator('input[type="password"]').fill("test-password-123");
    await host.getByRole("button", { name: "ورود", exact: true }).click();
    await page.waitForFunction(() => document.getElementById("authScreen")?.style.display === "none",
      { timeout: 10000 });
    const traineeCalls = await page.evaluate(() => window.__authV2TestState.calls);
    assert.ok(traineeCalls.some(call => call.method === "setSession"),
      "trainee adapter must persist the returned session");
    assert.ok(traineeCalls.some(call => call.method === "getSession"),
      "trainee adapter must verify the persisted session");
    assert.ok(traineeCalls.some(call => call.method === "from" && call.table === "profiles"),
      "trainee alias login must verify the trainee profile role");
    assert.ok(traineeCalls.some(call => call.method === "finishLogin" && call.userId === "test-trainee-user"),
      "trainee adapter must hand the authenticated user to the host login flow");
    console.log("PASS: trainee alias-email login flow at " + viewport.width + "px.");

    const legacyCalls = await runTraineeFailureScenario("legacy-phone", "ورود", 2);
    assert.ok(legacyCalls.some(x => x.method === "signInWithPassword" && x.input.phone === "+989121234567"),
      "legacy phone fallback must use normalized E.164 phone");
    assert.ok(legacyCalls.some(x => x.method === "finishLogin" && x.userId === "test-trainee-user"),
      "legacy phone account must reach the host login flow");
    console.log("PASS: legacy Phone Auth fallback at " + viewport.width + "px.");

    const wrongRoleCalls = await runTraineeFailureScenario("wrong-role", "دسترسی شاگرد ندارد", 1);
    assert.ok(wrongRoleCalls.some(x => x.method === "signOut"),
      "wrong-role trainee alias must sign out the session");
    console.log("PASS: trainee role mismatch is rejected and signed out.");

    const invalidCalls = await runTraineeFailureScenario("invalid-credentials", "شماره موبایل یا رمز عبور اشتباه است", 2);
    assert.equal(invalidCalls.some(x => x.method === "finishLogin"), false,
      "invalid credentials must never reach finishLogin");
    console.log("PASS: invalid credentials are rejected without dashboard handoff.");

    const sessionCalls = await runTraineeFailureScenario("session-failure", "mock session persistence failure", 1);
    assert.equal(sessionCalls.some(x => x.method === "finishLogin"), false,
      "session persistence failure must never reach finishLogin");
    console.log("PASS: session persistence failure blocks dashboard handoff.");

    await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const host = document.getElementById("seh-auth-v2-host");
      return !!host && host.dataset.sehReady !== "fallback" && host.style.visibility === "visible" &&
        !!host.shadowRoot?.querySelector("button");
    }, { timeout: 20000 });
    await installAuthStub();
    const coachHost = page.locator("#seh-auth-v2-host");
    await coachHost.getByRole("button", { name: /ورود مربیان/ }).first().click();
    await coachHost.getByRole("heading", { name: "ورود مربیان" }).waitFor();
    assert.equal(await coachHost.locator('input[type="email"]').count(), 1);
    assert.equal(await coachHost.locator('input[type="password"]').count(), 1);
    await coachHost.locator('input[type="email"]').fill("coach@sehgaleh.ir");
    await coachHost.locator('input[type="password"]').fill("test-password-123");
    await coachHost.getByRole("button", { name: "ورود مربی", exact: true }).click();
    await page.waitForFunction(() => document.getElementById("authScreen")?.style.display === "none",
      { timeout: 10000 });
    const coachCalls = await page.evaluate(() => window.__authV2TestState.calls);
    assert.ok(coachCalls.some(call => call.method === "from" && call.table === "profiles"),
      "coach adapter must check the profile role");
    assert.ok(coachCalls.some(call => call.method === "finishLogin" && call.userId === "test-coach-user"),
      "coach adapter must hand the authenticated user to the host login flow");

    const runCoachFailureScenario = async (scenario, expectedText) => {
      await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const h = document.getElementById("seh-auth-v2-host");
        return !!h && h.dataset.sehReady !== "fallback" && h.style.visibility === "visible" &&
          !!h.shadowRoot?.querySelector("button");
      }, { timeout: 20000 });
      await installAuthStub();
      await page.evaluate(scenario => {
        const state = window.__authV2TestState;
        state.scenario = scenario;
        const auth = window.AUTH_SUPABASE.auth;
        auth.signInWithPassword = async input => {
          state.calls.push({ method: "signInWithPassword", input });
          if (scenario === "invalid-credentials") {
            return { data: { user: null, session: null }, error: { message: "Invalid login credentials" } };
          }
          const user = { id: "test-coach-user", email: input.email };
          state.session = { user, access_token: "mock-access-token", refresh_token: "mock-refresh-token" };
          return { data: { user, session: state.session }, error: null };
        };
        window.AUTH_SUPABASE.from = table => ({
          select() { return this; },
          eq() { return this; },
          async maybeSingle() {
            state.calls.push({ method: "from", table });
            if (scenario === "profile-query-failure") {
              return { data: null, error: { message: "mock coach profile query failure" } };
            }
            return { data: { role: scenario === "wrong-role" ? "trainee" : "coach" }, error: null };
          },
        });
        if (scenario === "handoff-failure") {
          window.finishLogin = async user => {
            state.calls.push({ method: "finishLogin", userId: user.id });
            throw new Error("mock coach handoff failure");
          };
        }
      }, scenario);
      const h = page.locator("#seh-auth-v2-host");
      await h.getByRole("button", { name: /ورود مربیان/ }).first().click();
      await h.getByRole("heading", { name: "ورود مربیان" }).waitFor();
      await h.locator('input[type="email"]').fill("coach@sehgaleh.ir");
      await h.locator('input[type="password"]').fill("test-password-123");
      await h.getByRole("button", { name: "ورود مربی", exact: true }).click();
      await h.getByRole("alert").waitFor({ timeout: 10000 });
      const alertText = await h.getByRole("alert").innerText();
      assert.ok(alertText.includes(expectedText),
        scenario + ": expected coach error text, got: " + alertText);
      assert.notEqual(await page.locator("#authScreen").evaluate(el => getComputedStyle(el).display), "none",
        scenario + ": failed coach login must keep the login screen visible");
      const calls = await page.evaluate(() => window.__authV2TestState.calls);
      assert.equal(calls.some(x => x.method === "finishLogin" && scenario !== "handoff-failure"), false,
        scenario + ": rejected coach login must not complete dashboard handoff");
      if (scenario === "wrong-role") {
        assert.ok(calls.some(x => x.method === "signOut"), "wrong-role coach must sign out");
      }
      if (scenario === "handoff-failure") {
        assert.ok(calls.some(x => x.method === "finishLogin"), "handoff failure scenario must reach host handoff");
      }
      return calls;
    };

    await runCoachFailureScenario("wrong-role", "این حساب دسترسی مربی ندارد");
    console.log("PASS: coach role mismatch is rejected and signed out.");
    await runCoachFailureScenario("invalid-credentials", "Invalid login credentials");
    console.log("PASS: invalid coach credentials are rejected.");
    await runCoachFailureScenario("profile-query-failure", "mock coach profile query failure");
    console.log("PASS: coach profile lookup failure blocks dashboard handoff.");
    await runCoachFailureScenario("handoff-failure", "mock coach handoff failure");
    console.log("PASS: coach dashboard handoff failure is surfaced without hiding login.");

    const authRuntimeErrors = diagnostics.pageErrors.filter(error =>
      /auth-v2|seh-auth-v2|productionAuthAdapter|AuthV2/i.test(error.stack + " " + error.message)
    );
    assert.deepEqual(authRuntimeErrors, [],
      "no uncaught Auth V2 runtime errors: " + JSON.stringify(authRuntimeErrors));
    assert.deepEqual(diagnostics.externalRequests, [],
      "test must not contact external services: " + JSON.stringify(diagnostics.externalRequests));
    await context.close();
    console.log("PASS: coach successful adapter flow with isolated Supabase stub at " + viewport.width + "px.");
  }
  console.log("PASS: embedded Auth V2 UI, form validation, and successful coach/trainee adapter flows completed without external auth or database requests.");
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
