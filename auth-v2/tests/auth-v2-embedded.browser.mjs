import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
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
    const page = await browser.newPage({ viewport });
    const diagnostics = { pageErrors: [], consoleErrors: [], externalRequests: [] };
    page.on("pageerror", e => diagnostics.pageErrors.push({ message: e.message, stack: e.stack || "" }));
    page.on("console", m => { if (m.type() === "error") diagnostics.consoleErrors.push(m.text()); });
    page.on("request", r => { if (!r.url().startsWith(base)) diagnostics.externalRequests.push(r.url()); });
    await page.route("https://**/*", route => route.abort());
    await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const host = document.getElementById("seh-auth-v2-host");
      return !!host && host.dataset.sehReady !== "fallback" &&
        host.style.visibility === "visible" &&
        !!host.shadowRoot?.querySelector("button");
    }, { timeout: 20000 });

    const host = page.locator("#seh-auth-v2-host");
    assert.equal(await host.isVisible(), true, "Auth V2 host must be visible");
    assert.equal(await page.locator("#authScreen .auth-card").count(), 0,
      "legacy visible auth card must be removed after V2 mounts");
    assert.equal(await page.locator("#authScreen #traineeLoginBox").count(), 0,
      "legacy visible trainee login must be removed after V2 mounts");

    const traineePortal = host.getByRole("button", { name: /ورود شاگردان/ }).first();
    await traineePortal.click();
    await host.getByRole("heading", { name: "ورود شاگردان" }).waitFor();
    assert.equal(await host.locator('input[type="tel"]').count(), 1,
      "trainee screen must expose one mobile input");
    assert.equal(await host.locator('input[type="password"]').count(), 1,
      "trainee screen must expose password input");
    await host.getByRole("button", { name: "ورود", exact: true }).click();
    await host.getByRole("alert").first().waitFor();
    assert.ok((await host.getByRole("alert").first().innerText()).trim().length > 0,
      "empty trainee submission must show validation feedback");

    await host.getByRole("button", { name: "بازگشت به صفحه اصلی ورود" }).click();
    const coachPortal = host.getByRole("button", { name: /ورود مربیان/ }).first();
    await coachPortal.click();
    await host.getByRole("heading", { name: "ورود مربیان" }).waitFor();
    assert.equal(await host.locator('input[type="email"]').count(), 1,
      "coach screen must expose email input");
    assert.equal(await host.locator('input[type="password"]').count(), 1,
      "coach screen must expose password input");
    await host.getByRole("button", { name: "ورود مربی", exact: true }).click();
    await host.getByRole("alert").first().waitFor();

    const authRuntimeErrors = diagnostics.pageErrors.filter(error =>
      /auth-v2|seh-auth-v2|productionAuthAdapter|AuthV2/i.test(error.stack + " " + error.message)
    );
    assert.deepEqual(authRuntimeErrors, [],
      "no uncaught Auth V2 runtime errors: " + JSON.stringify(authRuntimeErrors));
    if (diagnostics.pageErrors.length) {
      console.log("INFO: pre-existing app-shell page errors outside Auth V2 scope: " +
        JSON.stringify(diagnostics.pageErrors));
    }
    assert.deepEqual(diagnostics.externalRequests, [],
      "test must not contact external services: " + JSON.stringify(diagnostics.externalRequests));
    await page.close();
    console.log("PASS: embedded Auth V2 render, legacy-card removal, trainee/coach navigation and form validation at " + viewport.width + "px.");
  }
  console.log("PASS: Auth V2 embedded browser smoke tests completed without external auth or database requests.");
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
