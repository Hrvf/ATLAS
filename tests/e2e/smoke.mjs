// End-to-end smoke test of the production build (dist/) on emulated iPhone and iPad viewports.
// Usage: npm run build && node tests/e2e/smoke.mjs [--shots]
// Checks: every route renders without uncaught errors, no horizontal overflow, DEMO mode works,
// command palette, backtest worker, portfolio transaction, offline reload via the service worker.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const DIST = new URL("../../dist/", import.meta.url).pathname;
const SHOTS = process.argv.includes("--shots");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };

const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "");
  try {
    const body = await readFile(join(DIST, p || "index.html"));
    res.writeHead(200, { "content-type": TYPES[extname(p || "index.html")] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const ROUTES = ["", "markets", "asset/AAPL", "asset/MC.PA?tab=fundamentals", "screener", "valuation", "portfolio", "paper", "backtest", "macro", "macro?tab=compare", "news", "news?tab=calendar", "ai", "academy", "academy?tab=quiz", "academy?tab=glossary&term=WACC", "calc", "calc?c=bond", "calc?c=loan", "alerts", "settings", "sources", "more"];
const results = [];
let failures = 0;
const check = (name, ok, detail = "") => {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
};

const browser = await chromium.launch();
if (SHOTS) await mkdir(new URL("../../screenshots/", import.meta.url), { recursive: true });

for (const [label, dev] of [["iPhone", devices["iPhone 15 Pro"] ?? devices["iPhone 13"]], ["iPad", devices["iPad Pro 11 landscape"] ?? devices["iPad (gen 7) landscape"]]]) {
  const ctx = await browser.newContext({ ...dev, serviceWorkers: "allow" });
  // Third-party APIs are unreachable from the test sandbox: fail them fast (the app must degrade gracefully).
  await ctx.route(/^https:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(BASE);
  await page.waitForSelector(".app", { timeout: 15000 });
  check(`${label}: app shell renders`, true);
  const demoBtn = page.getByRole("button", { name: /mode DÉMO/ });
  check(`${label}: no-data notice offers DEMO mode`, await demoBtn.first().waitFor({ timeout: 10000 }).then(() => true, () => false));
  await demoBtn.first().click();
  await page.waitForSelector(".banner.demo", { timeout: 10000 });
  await page.waitForTimeout(400);
  check(`${label}: DEMO banner visible`, await page.locator(".banner.demo").isVisible());

  for (const r of ROUTES) {
    await page.goto(`${BASE}#/${r}`);
    await page.waitForTimeout(700);
    await page.waitForFunction(() => !document.querySelector(".splash"), null, { timeout: 5000 }).catch(() => {});
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h1: document.querySelector("h1")?.textContent ?? "", crash: /Une erreur est survenue|Something went wrong/.test(document.body.innerText) }));
    check(`${label}: #/${r || "(cockpit)"} renders`, !m.crash && (r === "" || m.h1.length > 0), m.h1);
    check(`${label}: #/${r || "(cockpit)"} no horizontal overflow`, m.sw <= m.cw + 1, `${m.sw}px vs ${m.cw}px`);
    if (SHOTS && ["", "markets", "asset/AAPL", "portfolio", "valuation", "backtest", "ai", "macro", "academy", "more", "settings", "news", "news?tab=calendar"].includes(r)) await page.screenshot({ path: `screenshots/${label}-${(r || "cockpit").replace(/[^a-z0-9]+/gi, "_")}.png` });
  }

  // Command palette: "MC" must offer LVMH.
  await page.goto(`${BASE}#/`);
  await page.waitForTimeout(300);
  if (label === "iPad") await page.keyboard.press("Meta+k");
  else await page.getByRole("button", { name: /Recherche/ }).first().click();
  const input = page.locator(".palette input");
  await input.waitFor({ timeout: 5000 });
  await input.fill("MC");
  await page.waitForTimeout(200);
  check(`${label}: palette "MC" → LVMH`, /LVMH/i.test(await page.locator(".palette").innerText()));
  await input.fill("DCF");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  check(`${label}: palette DCF navigates to valuation`, page.url().includes("valuation"));

  // Backtest in a Web Worker (DEMO data).
  await page.goto(`${BASE}#/backtest?s=AAPL`);
  await page.getByRole("button", { name: "Lancer le backtest" }).click();
  const ok = await page.getByText("Rendement total (TWR)").waitFor({ timeout: 20000 }).then(() => true, () => false);
  check(`${label}: backtest runs in worker`, ok);
  if (SHOTS && ok) await page.screenshot({ path: `screenshots/${label}-backtest-result.png`, fullPage: false });

  // Calculator value check (loan 200k, 3.5 %, 20 years → 1 159,92 / month).
  await page.goto(`${BASE}#/calc?c=loan`);
  await page.waitForTimeout(300);
  check(`${label}: loan calculator`, /1\s?159,92/.test(await page.locator(".panel").first().innerText()));

  // Offline: the service worker must serve the app shell.
  await page.goto(BASE);
  const swReady = await page.evaluate(async () => {
    if (!navigator.serviceWorker) return false;
    await navigator.serviceWorker.ready;
    return true;
  }).catch(() => false);
  if (swReady) {
    await page.reload();
    await page.waitForTimeout(800);
    await ctx.setOffline(true);
    await page.reload().catch(() => {});
    const offlineOk = await page.waitForSelector(".app", { timeout: 8000 }).then(() => true, () => false);
    check(`${label}: offline reload served by service worker`, offlineOk);
    await ctx.setOffline(false);
  } else check(`${label}: service worker registered`, false);

  check(`${label}: no uncaught page errors`, errors.length === 0, errors.slice(0, 3).join(" | "));
  await ctx.close();
}

await browser.close();
server.close();
console.log(results.join("\n"));
console.log(`\n${results.length - failures}/${results.length} checks passed`);
process.exit(failures ? 1 : 0);
