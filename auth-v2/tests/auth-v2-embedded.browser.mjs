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
const serviceWorkerSource = fs.readFileSync(path.join(root, "sw.js"), "utf8");
assert.doesNotThrow(() => new Function(serviceWorkerSource), "service worker must be valid JavaScript before candidate publication");

// Registration contract guard: age is stored on the trainee profile, while the
// coach review panel must read it through trainee_id (not assume birth_date).
const registrationAdapter = fs.readFileSync(
  path.join(root, "auth-v2/src/services/productionAuthAdapter.ts"), "utf8"
);
const registrationFunction = fs.readFileSync(
  path.join(root, "supabase/functions/trainee-registration-request/index.ts"), "utf8"
);
assert.ok(registrationAdapter.includes("age: Number(normalizeDigits(payload.age))"),
  "Auth V2 must send the validated trainee age");
for (const field of ["height", "current_weight", "goal", "training_history",
  "injuries", "home_equipment", "training_type", "weekly_sessions",
  "training_days", "training_time"]) {
  assert.ok(registrationFunction.includes(field),
    "registration backend must preserve the " + field + " field");
}
assert.ok(registrationFunction.includes("age, height, current_weight: weight"),
  "registration backend must save age and body metrics to the trainee profile");
assert.ok(registrationFunction.includes('from("trainee_registration_requests")') && registrationFunction.includes("preferred_time_slot: preferredTimeSlot") && registrationFunction.includes("notes,"),
  "registration backend must retain notes and preferred time slot in the registration request");
assert.ok(hostHtml.includes(".select('id,trainee_id,full_name,phone,created_at,status"),
  "coach review query must include trainee_id for age lookup");
assert.ok(hostHtml.includes("ageByTrainee.get(String(r.trainee_id))"),
  "coach review panel must display age from the trainee profile");
const coachReviewStart = hostHtml.indexOf("window.reviewTraineeRequest=async function(id,decision){");
const coachReviewEnd = hostHtml.indexOf("\n  window.setCoachFilter", coachReviewStart);
assert.ok(coachReviewStart >= 0 && coachReviewEnd > coachReviewStart,
  "coach registration review handler must exist");
const coachReviewSource = hostHtml.slice(coachReviewStart, coachReviewEnd);
assert.ok(coachReviewSource.includes("با همان شماره موبایل و رمز شخصی ثبت‌نام وارد می‌شود"),
  "coach approval must explain the actual personal-password login flow");
assert.ok(!coachReviewSource.includes("123456") && !coachReviewSource.includes("ورود خودکار"),
  "coach approval must not promise an obsolete default password or automatic login");
assert.ok(hostHtml.includes("value!==null&&value!==undefined&&value!==''"),
  "schedule application must not overwrite existing profile fields with empty request values");
console.log("PASS: trainee registration data contract and coach approval messaging are aligned.");

// Alias-email registration/login contract guard. New accounts must be created
// with the same deterministic alias that Auth V2 uses for sign-in; legacy
// Phone Auth remains a login fallback only.
assert.ok(registrationFunction.includes("email: await authAliasForPhone(p)"),
  "new trainee registration must create the deterministic email alias");
assert.ok(registrationFunction.includes("email_confirm: true"),
  "alias email must be confirmed for password sign-in");
assert.ok(!registrationFunction.includes("phone_confirm: true"),
  "new registrations must not silently use legacy Phone Auth creation");
assert.ok(registrationFunction.includes("user_metadata: { full_name: name, phone: p, role: \"trainee\""),
  "registration must preserve the trainee phone and role in Auth metadata");
assert.ok(registrationAdapter.includes("email: await authAliasForPhone(phone)"),
  "trainee login must use the same deterministic email alias");
assert.ok(registrationAdapter.includes("signInWithPassword({ phone, password })"),
  "legacy Phone Auth login compatibility must remain available");
assert.ok(hostHtml.includes("if(user && user.phone){"),
  "legacy phone-auth sessions must continue through the host trainee handler");
assert.ok(hostHtml.includes("if(rows.length&&rows[0].role==='trainee'){await setupTraineeAuth(user);return;}"),
  "alias-email trainee sessions must route through the host trainee handler");
assert.ok(hostHtml.includes("c.approval_status && c.approval_status!=='active'"),
  "pending trainee accounts must be blocked from the trainee dashboard");
console.log("PASS: alias-email registration, trainee login, legacy compatibility, and approval gate are aligned.");

const recoveryAdapter = fs.readFileSync(
  path.join(root, "auth-v2/src/services/productionAuthAdapter.ts"), "utf8"
);
const recoveryScreen = fs.readFileSync(
  path.join(root, "auth-v2/src/components/auth/TraineeRecoveryScreen.tsx"), "utf8"
);
const recoveryFunction = fs.readFileSync(
  path.join(root, "supabase/functions/trainee-password-recovery-preauth/index.ts"), "utf8"
);
assert.ok(recoveryAdapter.includes("'trainee-password-recovery-preauth'"),
  "Auth V2 recovery must call the pre-auth recovery endpoint");
assert.ok(recoveryAdapter.includes("crypto.randomUUID()") && recoveryAdapter.includes("crypto.getRandomValues"),
  "recovery request id and claim token must use browser cryptographic randomness");
assert.ok(recoveryAdapter.includes("window.sessionStorage") && recoveryAdapter.includes("claimToken"),
  "recovery capability must be held in tab-scoped session storage");
const recoveryRequestImpl = recoveryAdapter.slice(
  recoveryAdapter.indexOf("async function requestTraineeRecovery"),
  recoveryAdapter.indexOf("async function getTraineeRecoveryCode")
);
assert.ok(recoveryRequestImpl.includes("readStoredRecovery()") &&
  recoveryRequestImpl.includes("existing.phone === phone") &&
  recoveryRequestImpl.includes("request_id: stored.requestId"),
  "retry after a lost request response must reuse the existing claim instead of stranding a live request");
assert.ok(recoveryAdapter.includes("action: 'request'") &&
  recoveryAdapter.includes("action: 'code'") && recoveryAdapter.includes("action: 'reset'"),
  "Auth V2 adapter must implement request, code retrieval, and reset actions");
assert.ok(recoveryAdapter.includes("/^\\d{4}$/"),
  "four-digit recovery code validation must use a digit regex, not a literal backslash-d");
assert.ok(!recoveryAdapter.includes("claim_token=") && !recoveryAdapter.includes("request_id="),
  "recovery capability must not be placed in a URL");
for (const contract of [
  'Deno.env.get("RECOVERY_ALLOWED_ORIGIN")',
  'Deno.env.get("RECOVERY_NO_SMS_ENABLED") !== "true"',
  'action === "request"',
  'action === "code" || action === "reset"',
  'row.status !== "approved"',
  "MAX_ATTEMPTS",
  "claim_token_hash",
  "claim_expires_at",
  "token_expires_at"
]) {
  assert.ok(recoveryFunction.includes(contract),
    "pre-auth recovery backend must enforce contract: " + contract);
}
assert.ok(recoveryScreen.includes("stage==='request'") &&
  recoveryScreen.includes("stage==='pending'") &&
  recoveryScreen.includes("stage==='approved'") &&
  recoveryScreen.includes("stage==='completed'"),
  "trainee recovery UI must expose the complete request/approval/reset flow");
assert.ok(recoveryScreen.includes("بررسی تأیید مربی") &&
  recoveryScreen.includes("ثبت رمز جدید"),
  "trainee recovery UI must let the trainee check approval and set a new password");
console.log("PASS: Auth V2 pre-auth recovery adapter, capability handling, UI stages, and backend security contract are aligned.");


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

const traineeAuthRuntimeSource = hostHtml.slice(traineeAuthStart, traineeAuthEnd + 4);
const runtimeBrowser = await chromium.launch({ headless: true });
try {
  const runtimePage = await runtimeBrowser.newPage();
  const runtimeResult = await runtimePage.evaluate(async source => {
    const writes = [];
    const elements = new Map();
    const element = id => {
      if (!elements.has(id)) elements.set(id, { style: {}, value: "", textContent: "" });
      return elements.get(id);
    };
    window.AUTH_SUPABASE = { auth: { async signOut() { return { error: null }; } } };
    window.sbGet = async url => {
      if (!url.includes("auth_user_id=eq.test-trainee-user")) {
        throw new Error("unexpected lookup in pre-linked fixture: " + url);
      }
      return [{
        id: "trainee-fixture",
        auth_user_id: "test-trainee-user",
        approval_status: "active",
        full_name: "شاگرد آزمایشی",
        phone: "09120000000",
        gender: "زن",
        current_weight: 70,
        height: 170,
        training_type: "gym"
      }];
    };
    window.sbWrite = async (...args) => { writes.push(args); return []; };
    window.phoneNorm = () => "";
    window.showAuthError = message => { throw new Error("unexpected auth error: " + message); };
    window.$id = element;
    window.qsAll = () => [];
    window.addScheduleUI = () => {};
    window.showSection = () => {};
    window.calcAge = () => null;
    window.isoToJalaliDate = () => "";
    for (const name of ["loadNutritionForClient","loadWorkoutForClient","loadSupplements",
      "loadInjuries","loadActivityToday","loadDashboard","loadProgressHistory","loadFastingSummary"]) {
      window[name] = async () => {};
    }
    window.authProfile = null;
    window.clients = [];
    window.currentClient = null;
    const runSetup = new Function(source + "; return setupTraineeAuth;")();
    await runSetup({ id: "test-trainee-user", user_metadata: {} });
    return {
      writes,
      authRole: window.authProfile?.role,
      traineeId: window.currentClient?.id,
      authScreenDisplay: element("authScreen").style.display,
      userBarDisplay: element("authUserBar").style.display
    };
  }, traineeAuthRuntimeSource);
  assert.equal(runtimeResult.writes.length, 0,
    "pre-linked trainee runtime must not issue any write/PATCH");
  assert.equal(runtimeResult.authRole, "trainee",
    "pre-linked trainee runtime must establish trainee auth profile");
  assert.equal(runtimeResult.traineeId, "trainee-fixture",
    "pre-linked trainee runtime must select the matching trainee record");
  assert.equal(runtimeResult.authScreenDisplay, "none",
    "pre-linked trainee runtime must complete the host login handoff");
  assert.equal(runtimeResult.userBarDisplay, "block",
    "pre-linked trainee runtime must show the authenticated user bar");
  console.log("PASS: real setupTraineeAuth runtime accepts a pre-linked fixture with zero writes.");
  await runtimePage.close();
} finally {
  await runtimeBrowser.close();
}

const linkingBrowser = await chromium.launch({ headless: true });
try {
  const linkingPage = await linkingBrowser.newPage();
  const linkingResult = await linkingPage.evaluate(async source => {
    const writes = [];
    const elements = new Map();
    const element = id => {
      if (!elements.has(id)) elements.set(id, { style: {}, value: "", textContent: "" });
      return elements.get(id);
    };
    const trainee = {
      id: "trainee-link-fixture",
      auth_user_id: null,
      approval_status: "active",
      full_name: "شاگرد آزمایشی جدید",
      phone: "09120000000",
      phone_normalized: "09120000000",
      gender: "زن",
      current_weight: 70,
      height: 170,
      training_type: "gym"
    };
    window.AUTH_SUPABASE = { auth: { async signOut() { return { error: null }; } } };
    window.sbGet = async url => {
      if (url.includes("auth_user_id=eq.test-trainee-user")) return [];
      if (url.includes("phone_normalized=eq.%2B989120000000")) return [trainee];
      return [];
    };
    window.sbWrite = async (...args) => { writes.push(args); return []; };
    window.phoneNorm = () => "+989120000000";
    window.showAuthError = message => { throw new Error("unexpected auth error: " + message); };
    window.$id = element;
    window.qsAll = () => [];
    window.addScheduleUI = () => {};
    window.showSection = () => {};
    window.calcAge = () => null;
    window.isoToJalaliDate = () => "";
    for (const name of ["loadNutritionForClient","loadWorkoutForClient","loadSupplements",
      "loadInjuries","loadActivityToday","loadDashboard","loadProgressHistory","loadFastingSummary"]) {
      window[name] = async () => {};
    }
    window.authProfile = null;
    window.clients = [];
    window.currentClient = null;
    const runSetup = new Function(source + "; return setupTraineeAuth;")();
    await runSetup({ id: "test-trainee-user", phone: "09120000000", user_metadata: {} });
    return {
      writes,
      linkedAuthId: trainee.auth_user_id,
      authRole: window.authProfile?.role,
      traineeId: window.currentClient?.id,
      authScreenDisplay: element("authScreen").style.display
    };
  }, traineeAuthRuntimeSource);
  assert.equal(linkingResult.writes.length, 1,
    "unlinked trainee runtime must issue exactly one account-link write");
  assert.equal(linkingResult.writes[0][1], "PATCH",
    "unlinked trainee account-link write must use PATCH");
  assert.equal(linkingResult.writes[0][2].auth_user_id, "test-trainee-user",
    "unlinked trainee PATCH must bind the authenticated user id");
  assert.equal(linkingResult.linkedAuthId, "test-trainee-user",
    "unlinked trainee fixture must become linked after successful PATCH");
  assert.equal(linkingResult.authRole, "trainee",
    "unlinked trainee runtime must complete trainee authentication");
  assert.equal(linkingResult.traineeId, "trainee-link-fixture",
    "unlinked trainee runtime must select the uniquely matched phone record");
  assert.equal(linkingResult.authScreenDisplay, "none",
    "unlinked trainee runtime must complete the host login handoff");
  console.log("PASS: real setupTraineeAuth runtime links one unique unlinked fixture with exactly one PATCH.");
  await linkingPage.close();
} finally {
  await linkingBrowser.close();
}

const ownershipBrowser = await chromium.launch({ headless: true });
try {
  const ownershipPage = await ownershipBrowser.newPage();
  const ownershipResult = await ownershipPage.evaluate(async source => {
    const writes = [];
    let signOutCalls = 0;
    let authError = "";
    const elements = new Map();
    const element = id => {
      if (!elements.has(id)) elements.set(id, { style: {}, value: "", textContent: "" });
      return elements.get(id);
    };
    const trainee = {
      id: "trainee-owned-fixture",
      auth_user_id: "another-auth-user",
      approval_status: "active",
      full_name: "شاگرد متصل به حساب دیگر",
      phone: "09120000000",
      phone_normalized: "09120000000"
    };
    window.AUTH_SUPABASE = { auth: { async signOut() { signOutCalls++; return { error: null }; } } };
    window.sbGet = async url => {
      if (url.includes("auth_user_id=eq.test-trainee-user")) return [];
      if (url.includes("phone_normalized=eq.%2B989120000000")) return [trainee];
      return [];
    };
    window.sbWrite = async (...args) => { writes.push(args); return []; };
    window.phoneNorm = () => "+989120000000";
    window.showAuthError = message => { authError = message; };
    window.$id = element;
    window.qsAll = () => [];
    window.addScheduleUI = () => {};
    window.showSection = () => {};
    window.calcAge = () => null;
    window.isoToJalaliDate = () => "";
    window.authProfile = null;
    window.clients = [];
    window.currentClient = null;
    const runSetup = new Function(source + "; return setupTraineeAuth;")();
    await runSetup({ id: "test-trainee-user", phone: "09120000000", user_metadata: {} });
    return { writes, signOutCalls, authError, authProfile: window.authProfile };
  }, traineeAuthRuntimeSource);
  assert.equal(ownershipResult.writes.length, 0,
    "trainee record owned by another auth user must never be patched");
  assert.equal(ownershipResult.signOutCalls, 1,
    "attempt to use another account's trainee record must sign out");
  assert.match(ownershipResult.authError, /قبلاً به حساب دیگری متصل شده است/,
    "attempt to use another account's trainee record must show the ownership error");
  assert.equal(ownershipResult.authProfile, null,
    "rejected ownership conflict must not establish a trainee auth profile");
  console.log("PASS: real setupTraineeAuth runtime rejects another user's linked trainee record without writes.");
  await ownershipPage.close();
} finally {
  await ownershipBrowser.close();
}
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
      window.__sehStartupVisibilityViolations = [];
      const sampleStartupPaint = () => {
        const body = document.body;
        const screen = document.getElementById("authScreen");
        const decided = screen && (screen.dataset.sehReady === "true" || screen.dataset.sehReady === "fallback" || (screen.style.display === "none" && !body?.classList.contains("locked")));
        if (decided) return;
        const page = document.querySelector(".page");
        if (body && page) {
          const style = getComputedStyle(page);
          if (style.display !== "none" && style.visibility !== "hidden") window.__sehStartupVisibilityViolations.push({ visibility: style.visibility, display: style.display });
        }
        requestAnimationFrame(sampleStartupPaint);
      };
      requestAnimationFrame(sampleStartupPaint);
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
    await page.waitForFunction(() => {
      const images = [...(document.getElementById("seh-auth-v2-host")?.shadowRoot?.querySelectorAll("img") || [])];
      return images.length >= 2 && images.every(image => image.complete && image.naturalWidth > 0);
    }, { timeout: 12000 });
    const entryImageResults = await page.evaluate(() => {
      const root = document.getElementById("seh-auth-v2-host")?.shadowRoot;
      return [...(root?.querySelectorAll("img") || [])].map(image => ({ alt: image.alt, src: image.currentSrc || image.src, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight }));
    });
    assert.ok(entryImageResults.some(image => image.alt.includes("ورزشکار") && image.naturalWidth > 0), "trainee entry portrait must load as a real image in Chromium");
    assert.ok(entryImageResults.some(image => image.alt.includes("مربی") && image.naturalWidth > 0), "coach entry portrait must load as a real image in Chromium");
    assert.equal(await page.evaluate(() => window.__sehStartupVisibilityViolations.length), 0, "dashboard shell must remain hidden throughout pre-auth startup");
    console.log("PASS: trainee and coach entry portraits load; dashboard stays hidden throughout pre-auth startup.");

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
        functions: {
          async invoke(name, options) {
            state.calls.push({ method: "functions.invoke", name, body: options?.body || {} });
            if (name !== "trainee-password-recovery-preauth") return { data: null, error: { message: "unexpected function name" } };
            if (options?.body?.action === "request") return { data: { success: true, status: "received", message: "درخواست ثبت شد." }, error: null };
            if (options?.body?.action === "code") return { data: { success: true, code: "4829", expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() }, error: null };
            if (options?.body?.action === "reset" && options?.body?.code !== "4829") {
              return { data: null, error: { message: "کد بازیابی نادرست است.", status: 400 } };
            }
            if (options?.body?.action === "reset") return { data: { success: true, message: "رمز جدید با موفقیت ثبت شد." }, error: null };
            return { data: null, error: { message: "unexpected recovery action" } };
          }
        }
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
    const recoveryHost = page.locator("#seh-auth-v2-host");
    await recoveryHost.getByRole("button", { name: /ورود شاگردان/ }).first().click();
    await recoveryHost.getByRole("button", { name: "فراموشی رمز عبور" }).click();
    await recoveryHost.locator("#recovery-mobile").fill("09121234567");
    await recoveryHost.getByRole("button", { name: "ارسال درخواست بازیابی" }).click();
    await recoveryHost.getByRole("status").waitFor();
    assert.ok((await recoveryHost.getByRole("status").innerText()).includes("درخواست ثبت شد"),
      "recovery request must display the generic accepted response");
    const requestCall = await page.evaluate(() => window.__authV2TestState.calls.find(x =>
      x.method === "functions.invoke" && x.body.action === "request"));
    assert.ok(requestCall?.body.request_id && requestCall?.body.claim_token,
      "recovery request must send request id and claim token");
    assert.match(requestCall.body.request_id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      "recovery request id must be a UUIDv4");
    assert.equal(requestCall.body.claim_token.length, 43,
      "recovery claim token must contain 256 bits encoded as base64url");
    assert.equal(new URL(page.url()).search.length, 0,
      "recovery capability must never appear in the browser URL");
    await recoveryHost.getByRole("button", { name: "بررسی تأیید مربی" }).click();
    await recoveryHost.locator("#recovery-new-password").waitFor();
    assert.equal(await recoveryHost.locator("#recovery-code").inputValue(), "4829",
      "approved recovery code must be retrieved for the trainee");
    await recoveryHost.locator("#recovery-new-password").fill("new-password-123");
    await recoveryHost.locator("#recovery-confirm-password").fill("new-password-123");
    await recoveryHost.locator("#recovery-code").fill("1111");
    await recoveryHost.getByRole("button", { name: "ثبت رمز جدید" }).click();
    await recoveryHost.getByRole("alert").waitFor();
    assert.ok((await recoveryHost.getByRole("alert").innerText()).includes("کد بازیابی نادرست است"),
      "incorrect recovery code must be surfaced without completing password reset");
    assert.equal(await recoveryHost.getByText("رمز عبور با موفقیت تغییر کرد").count(), 0,
      "incorrect code must not show the completed state");
    await recoveryHost.locator("#recovery-code").fill("۴۸۲۹");
    await recoveryHost.getByRole("button", { name: "ثبت رمز جدید" }).click();
    await recoveryHost.getByText("رمز عبور با موفقیت تغییر کرد").waitFor();
    const recoveryCalls = await page.evaluate(() => window.__authV2TestState.calls.filter(x => x.method === "functions.invoke"));
    assert.deepEqual(recoveryCalls.map(x => x.body.action), ["request", "code", "reset", "reset"],
      "recovery adapter must call request, code, and reset in order");
    assert.deepEqual(recoveryCalls.slice(2).map(x => x.body.code), ["1111", "4829"],
      "wrong code must be rejected and Persian digits normalized before retry");
    assert.equal(recoveryCalls[2].body.new_password, "new-password-123", "reset must submit the new password");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("fsg.authv2.recovery.v1")), null,
      "successful password reset must clear the recovery capability from session storage");
    console.log("PASS: embedded Auth V2 trainee recovery request, approval, code retrieval, and password reset flow.");

    await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const h = document.getElementById("seh-auth-v2-host");
      return !!h && h.dataset.sehReady !== "fallback" && h.style.visibility === "visible" &&
        !!h.shadowRoot?.querySelector("button");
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
