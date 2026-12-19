// Probe: print section info and render test stills to frames/probe/.
import fs from "node:fs";
import path from "node:path";
import { openScene, saveB64, here } from "./lib.mjs";

const out = path.join(here, "frames", "probe");
fs.mkdirSync(out, { recursive: true });
const { browser, page, readyText } = await openScene();
console.log(readyText);
const info = await page.evaluate(() => ({
  names: bd.sectionNames,
  bounds: bd.bounds,
  patched: bd.patched,
  missing: bd.missingRanges,
  summary: afterlight.world.summary,
  canvas: [afterlight.renderer.domElement.width, afterlight.renderer.domElement.height],
  stats: afterlight.pipeline.stats,
  startCam: bd.startCam,
  settings: afterlight.s,
}));
console.log(JSON.stringify(info, null, 1));

const T0 = 100, dt = 1 / 30;
async function still(name, state, frames = 40) {
  const t = Date.now();
  await page.evaluate(({ state, frames, T0, dt }) => {
    bd.apply(state);
    afterlight.pipeline.reset();
    for (let i = frames; i >= 0; i--) bd.render(T0 - i * dt, dt);
  }, { state, frames, T0, dt });
  await saveB64(path.join(out, name + ".png"), await page.evaluate(() => bd.capture()));
  console.log("still", name, Date.now() - t, "ms");
}
const n = info.names.length;
const hidden = (keep) => {
  const r = {};
  for (let i = 0; i <= n; i++) if (!keep.includes(i)) r[i] = -1e4;
  return r;
};
const clay = { clay: 1, air: 0, dust: 0, halo: 0, bodycam: 0, grain: 0, fringe: 0, distort: 0, sharpness: 0, motion: 0, reflections: false, sun: 0, spec: 0, refl: 0, skyClay: [1.6, 1.6, 1.6] };
await still("00_final", {}, 90);
await still("01_clay_all", clay);
const order = process.argv[2] === "each" ? [...Array(n + 1).keys()] : [];
for (const i of order) await still(`sec_${String(i).padStart(2, "0")}_${info.names[i] ?? "scree"}`, { ...clay, reveal: hidden([i]) });
await browser.close();
