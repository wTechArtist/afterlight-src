// v3 probe: walker paths and room candidates (quick 16-sample stills).
//   node probe3.mjs walk '<frames-json>'   simulate + stills along a path
//   node probe3.mjs room x z yaw pitch      torch off/on stills at a pose
import fs from "node:fs";
import path from "node:path";
import { openScene, saveB64, here } from "./lib.mjs";
import { FINAL, SKY_CLAY, T0 } from "./timeline2.mjs";

const dir = path.join(here, "frames", "probe3");
fs.mkdirSync(dir, { recursive: true });
const { browser, page } = await openScene();
await page.evaluate(({ sky, FINAL }) => {
  bd.apply({ ...FINAL, skyClay: sky });
  bd.offlineQuality();
  window.spawn0 = { ...afterlight.walker.motion.spawn, y: 0 };
}, { sky: SKY_CLAY, FINAL });
const mode = process.argv[2];
const N = +(process.env.N ?? 16);

if (mode === "walk") {
  const frames = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  const shots = (process.argv[4] ?? "0").split(",").map(Number);
  const tag = process.argv[5] ?? "walk";
  const start = process.argv[6] ? JSON.parse(process.argv[6]) : null;
  const res = await page.evaluate(({ frames, start }) => {
    window.sim = bd.simulate({ start: start ?? window.spawn0, frames });
    return { body: window.sim.body.filter((b, i) => i % 15 === 14).map((b) => [b.x, b.y, b.z, b.yaw, b.pitch, b.speed].map((v) => +v.toFixed(3))), events: window.sim.events.length };
  }, { frames, start });
  console.log(JSON.stringify(res));
  for (const f of shots) {
    const b64 = await page.evaluate(async ({ f, N, T0, torch }) => {
      bd.apply({ ...bd.FINAL_STATE, torch });
      bd.renderMoving({ time: T0 + f / 30, samples: N, steps: window.sim.steps, center: f * 4, open: f * 4, close: f * 4, torch: torch ? { reset: true } : null });
      return await bd.capture("image/jpeg");
    }, { f, N, T0, torch: process.env.TORCH === "1" });
    await saveB64(path.join(dir, `${tag}_${String(f).padStart(4, "0")}.jpg`), b64);
  }
} else if (mode === "room") {
  const [x, z, yaw, pitch] = process.argv.slice(3, 7).map(Number);
  const tag = process.argv[7] ?? "room";
  for (const torch of [false, true]) {
    const r = await page.evaluate(async ({ x, z, yaw, pitch, N, T0, torch }) => {
      window.sim = bd.simulate({ start: { x, z, y: 0, yaw, pitch }, frames: [{}] });
      bd.apply({ ...bd.FINAL_STATE, torch });
      const o = bd.renderMoving({ time: T0, samples: N, steps: window.sim.steps, center: 0, open: 0, close: 0, torch: torch ? { reset: true } : null });
      return { o, b64: await bd.capture("image/jpeg"), pos: bd.getCamera() };
    }, { x, z, yaw, pitch, N, T0, torch });
    console.log(tag, torch, JSON.stringify(r.o), JSON.stringify(r.pos.p.map((v) => +v.toFixed(2))));
    await saveB64(path.join(dir, `${tag}_${torch ? "on" : "off"}.jpg`), r.b64);
  }
}
await browser.close();
