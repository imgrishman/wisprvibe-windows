import { chromium } from "playwright";

const pages = [
  { name: "hub", url: "http://localhost:5173/src/renderer/hub/hub.html", expect: "Voice Flow" },
  { name: "orb", url: "http://localhost:5173/src/renderer/orb/orb.html", expect: "Voice Flow" }
];

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();

for (const pageCfg of pages) {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto(pageCfg.url, { waitUntil: "networkidle" });
  const body = await page.locator("body").innerText();
  if (!body.includes(pageCfg.expect)) {
    throw new Error(`Expected text not found for ${pageCfg.name}: ${pageCfg.expect}`);
  }
  console.log(`[ok] ${pageCfg.name} loaded`);
  if (errors.length) {
    console.log(`[warn] ${pageCfg.name} page errors:`);
    for (const e of errors) console.log(`  - ${e}`);
  }
  await page.close();
}

await browser.close();
