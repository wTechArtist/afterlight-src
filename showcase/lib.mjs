// Shared browser bootstrap for the breakdown tools.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const URL_ = process.env.AFTERLIGHT_URL ?? "http://localhost:8090/?qa&hdr=0&quality=high";

export async function openScene() {
  const browser = await chromium.launch({
    channel: process.env.AFTERLIGHT_CHANNEL ?? "msedge",
    headless: false,
    args: [
      "--use-angle=d3d11",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--force-color-profile=srgb",
      "--window-size=1940,1200",
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const ready = new Promise((resolve, reject) => {
    page.on("console", (m) => {
      const t = m.text();
      if (t.startsWith("Afterlight ready")) resolve(t);
      else if (m.type() === "error") console.log("[page error]", t.slice(0, 300));
    });
    page.on("pageerror", (e) => console.log("[pageerror]", e.message));
    setTimeout(() => reject(Error("timeout waiting for Afterlight ready")), 180000);
  });
  await page.goto(URL_);
  const readyText = await ready;
  await page.waitForFunction(() => !!window.afterlight);
  await page.addStyleTag({ content: "html,body{overflow:hidden!important} #intro,#panel,#toast,#pause,#torch-toggle,#edr{display:none!important}" });
  await page.addScriptTag({ path: path.join(here, "layers.js") });
  return { browser, page, readyText };
}

export async function saveB64(file, b64) {
  await fs.promises.writeFile(file, Buffer.from(b64, "base64"));
}
