// Renders the PWA icons from the SVG logo with the pre-installed Chromium (run: node scripts/make-icons.mjs).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // pre-installed globally
const make = (size, pad) => `<html><body style="margin:0;background:#090C10"><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect width="64" height="64" fill="#090C10"/><g transform="translate(${pad} ${pad}) scale(${(64 - 2 * pad) / 64})"><path d="M14 48 L32 14 L50 48" fill="none" stroke="#FF9E32" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="M21 38 H43" stroke="#FF9E32" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="14" r="3.2" fill="#E5E7EB"/></g></svg></body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of [["icon-192", 192, 4], ["icon-512", 512, 4], ["apple-touch-icon", 180, 6], ["maskable-512", 512, 12]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(make(size, pad));
  await page.screenshot({ path: `public/icons/${name}.png`, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
console.log("icons written");
