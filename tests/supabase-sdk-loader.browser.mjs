import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  const file = path.resolve(root, "." + pathname);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end("Not found"); return;
  }
  const ext = path.extname(file);
  const type = ext === ".html" ? "text/html; charset=utf-8" :
    ext === ".js" ? "text/javascript; charset=utf-8" :
    ext === ".css" ? "text/css; charset=utf-8" : "application/octet-stream";
  res.writeHead(200, { "content-type": type });
  fs.createReadStream(file).pipe(res);
});

async function testEngine(name, browserType, base) {
  const browser = await browserType.launch({ headless: true });
  try {
    // Success path: real production HTML + real local SDK. External services
    // are blocked, so no authentication or trainee data access can occur.
    const good = await browser.newPage();
    const sdkResponses = [];
    const startupDiagnostics = { pageErrors: [], consoleErrors: [], failedRequests: [] };
    good.on("pageerror", error => startupDiagnostics.pageErrors.push(error.message));
    good.on("console", message => { if (message.type() === "error") startupDiagnostics.consoleErrors.push(message.text()); });
    good.on("requestfailed", request => startupDiagnostics.failedRequests.push({
      url: request.url(), error: request.failure()?.errorText || "unknown"
    }));
    good.on("response", response => {
      if (response.url().includes("/vendor/supabase-2.119.0.js")) sdkResponses.push(response.status());
    });
    // Hold the local SDK request open to prove the parser-blocking script
    // prevents application/client initialization until the SDK has arrived.
    let releaseSdk;
    const sdkGate = new Promise(resolve => { releaseSdk = resolve; });
    const sdkRequest = good.waitForRequest(request =>
      request.url().includes("/vendor/supabase-2.119.0.js")
    );
    await good.route("**/vendor/supabase-2.119.0.js", route =>
      sdkGate.then(() => route.continue())
    );
    await good.route("https://**/*", route => route.abort());
    await good.goto(base + "/index.html", { waitUntil: "commit" });
    await sdkRequest;
    const beforeSdk = await good.evaluate(() => ({
      clientCreated: !!window.AUTH_SUPABASE,
      ready: window.__sehSupabaseSdkReady === true
    }));
    assert.equal(beforeSdk.clientCreated, false, name + ": app must not initialize before SDK response");
    assert.equal(beforeSdk.ready, false, name + ": SDK must remain unready while response is held");
    releaseSdk();
    try {
      await good.waitForFunction(() =>
        window.__sehSupabaseSdkReady === true &&
        window.AUTH_SUPABASE &&
        typeof window.AUTH_SUPABASE.auth?.getSession === "function",
        { timeout: 15000 }
      );
    } catch (error) {
      const state = await good.evaluate(() => ({
        ready: window.__sehSupabaseSdkReady,
        failed: window.__sehSupabaseSdkLoadFailed,
        hasGlobal: !!window.supabase,
        createClient: typeof window.supabase?.createClient,
        hasClient: !!window.AUTH_SUPABASE,
        sdkScript: document.getElementById("seh-supabase-sdk")?.outerHTML,
        url: location.href
      })).catch(e => ({ evaluateError: e.message }));
      throw new Error(name + ": SDK startup did not reach ready state. " +
        JSON.stringify({ state, sdkResponses, startupDiagnostics, timeout: error.message }));
    }
    assert.deepEqual(sdkResponses, [200], name + ": local SDK must load exactly once.");
    const success = await good.evaluate(() => ({
      ready: window.__sehSupabaseSdkReady,
      failed: window.__sehSupabaseSdkLoadFailed,
      clientReady: !!window.AUTH_SUPABASE && typeof window.AUTH_SUPABASE.auth?.getSession === "function",
      sdkUrl: document.getElementById("seh-supabase-sdk")?.src
    }));
    assert.equal(success.ready, true, name + ": SDK ready flag");
    assert.equal(success.failed, false, name + ": SDK failure flag");
    assert.equal(success.clientReady, true, name + ": Supabase client readiness");
    assert.match(success.sdkUrl, /\/vendor\/supabase-2\.119\.0\.js$/);
    await good.close();

    // Failure path: simulate local SDK 404. Startup must stop before client init.
    const bad = await browser.newPage();
    const pageErrors = [];
    const failureDiagnostics = { consoleErrors: [], failedRequests: [] };
    bad.on("pageerror", error => pageErrors.push(error.message));
    bad.on("console", message => { if (message.type() === "error") failureDiagnostics.consoleErrors.push(message.text()); });
    bad.on("requestfailed", request => failureDiagnostics.failedRequests.push({
      url: request.url(), error: request.failure()?.errorText || "unknown"
    }));
    await bad.route("**/vendor/supabase-2.119.0.js", route =>
      route.fulfill({ status: 404, contentType: "text/plain", body: "simulated missing local SDK" })
    );
    await bad.route("https://**/*", route => route.abort());
    await bad.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
    try {
      await bad.waitForFunction(() => {
        const box = document.getElementById("authError");
        return window.__sehSupabaseSdkLoadFailed === true && box?.style.display === "block";
      }, { timeout: 10000 });
    } catch (error) {
      const state = await bad.evaluate(() => {
        const box = document.getElementById("authError");
        return {
          failed: window.__sehSupabaseSdkLoadFailed,
          ready: window.__sehSupabaseSdkReady,
          hasClient: !!window.AUTH_SUPABASE,
          authErrorExists: !!box,
          authErrorDisplay: box?.style.display,
          authErrorText: box?.textContent,
          sdkScript: document.getElementById("seh-supabase-sdk")?.outerHTML,
          url: location.href
        };
      }).catch(e => ({ evaluateError: e.message }));
      throw new Error(name + ": simulated SDK 404 did not reach guarded failure UI. " +
        JSON.stringify({ state, pageErrors, failureDiagnostics, timeout: error.message }));
    }
    const failure = await bad.evaluate(() => ({
      failed: window.__sehSupabaseSdkLoadFailed,
      clientCreated: !!window.AUTH_SUPABASE,
      message: document.getElementById("authError")?.textContent || ""
    }));
    assert.equal(failure.failed, true, name + ": SDK failure flag");
    assert.equal(failure.clientCreated, false, name + ": no client may be created after SDK 404");
    assert.match(failure.message, /کتابخانه اتصال/);
    assert.ok(pageErrors.some(message => message.includes("Supabase SDK unavailable")),
      name + ": guarded startup must stop explicitly");
    await bad.close();
    console.log("PASS: " + name + " success and 404 startup paths");
  } finally {
    await browser.close();
  }
}

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const base = "http://127.0.0.1:" + address.port;
try {
  for (const [name, browserType] of [["Chromium", chromium], ["Firefox", firefox], ["WebKit", webkit]]) {
    await testEngine(name, browserType, base);
  }
  console.log("PASS: all three browser engines loaded the local pinned SDK and safely stopped on simulated SDK 404 without touching real account data.");
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
