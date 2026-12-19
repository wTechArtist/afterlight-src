// v3 offline renderer for the walkthrough segments (appended after v2).
// Every frame: N stratified sub-pixel jitters, camera interpolated across a
// 180 deg shutter (frame pose +-1/120 s) from the engine's own WalkMotion,
// scene time fixed per frame, auto exposure adapting frame to frame.
//   node render3.mjs --bench                 ms/frame at N=64/128 (A walking, B torch)
//   node render3.mjs --preview [N]           whole timeline at N (default 8) -> frames/preview3/*.jpg
//   node render3.mjs --check [N]             static-pose shimmer check -> out/stability_v3.json
//   node render3.mjs [--samples N]           full render -> frames/raw3/f_%05d.png
// Options: --bstart hall|snap   exposure state at the start of B (default snap = eyes adapted to the dark room)
import fs from "node:fs";
import path from "node:path";
import { openScene, saveB64, here } from "./lib.mjs";
import { FINAL, SKY_CLAY } from "./timeline2.mjs";
import { buildTimeline3, inputsA, inputsB, B_START, A_FRAMES, T0, DT } from "./timeline3.mjs";

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? d : process.argv[i + 1] ?? d;
};
const tl = buildTimeline3();
const bstart = arg("--bstart", "snap");
console.log("v3 frames", tl.frames.length, "=", (tl.frames.length / 30).toFixed(2), "s");
const { browser, page, readyText } = await openScene();
console.log(readyText);

const setup = await page.evaluate(({ sky, FINAL, inA, inB, B_START, T0, A_FRAMES, DT, bstart }) => {
  bd.apply({ ...FINAL, skyClay: sky });
  bd.clearDrips();
  bd.offlineQuality();
  bd.resetWalker();
  window.F0 = bd.getCamera();
  const spawn0 = { ...afterlight.walker.motion.spawn, y: 0 };
  window.sims = { A: bd.simulate({ start: spawn0, frames: inA }), B: bd.simulate({ start: B_START, frames: inB }) };
  window.segT0 = { A: T0, B: T0 + (A_FRAMES + 1) * DT };
  window.evIdx = { A: 0, B: 0 };
  const s0 = window.sims.A.steps[0];
  const d0 = Math.max(...window.F0.p.map((v, i) => Math.abs(v - s0[i])), ...window.F0.r.map((v, i) => Math.abs(v - s0[3 + i])));
  window.step3 = async (fr, N, fmt = "image/png") => {
    const sim = window.sims[fr.seg];
    if (fr.seg === "B" && fr.i === 0 && bstart === "snap") window.meter = null;
    for (const d of fr.drips) bd.drop(d.p[0], d.p[1], d.p[2], d.t);
    // footstep ripples (engine's pipeline.set.step, same args as Walker.onStep)
    const ev = sim.events;
    while (window.evIdx[fr.seg] < ev.length && window.segT0[fr.seg] + ev[window.evIdx[fr.seg]].t <= fr.time + 1e-9) {
      const e = ev[window.evIdx[fr.seg]++];
      afterlight.pipeline.set.step(e.fx, e.gy, e.fz, window.segT0[fr.seg] + e.t, e.speed);
    }
    bd.apply({ ...FINAL, torch: fr.torch });
    const c = 4 * fr.i;
    const o = bd.renderMoving({
      time: fr.time, samples: N, steps: sim.steps, center: c, open: c - 1, close: c + 1,
      adapt: window.meter ? { last: window.meter } : null,
      torch: fr.torch ? { reset: fr.torchReset } : null,
    });
    window.meter = o.meter;
    return { b64: await bd.capture(fmt), info: { ...o, meter: o.meter.map((v) => +v.toFixed(4)), k: +o.k.toFixed(4), cam: bd.getCamera().p.map((v) => +v.toFixed(3)) } };
  };
  // v2-identical F0 still at T0 -> initial exposure state (and join reference)
  window.joinRef = async (N) => {
    bd.apply(FINAL);
    bd.setCamera(window.F0);
    bd.renderStill(T0, N);
    window.meter = bd.readMeter();
    return await bd.capture();
  };
  return {
    F0: window.F0, f0VsSim0: d0, stepsA: window.sims.A.steps.length, stepsB: window.sims.B.steps.length,
    eventsA: window.sims.A.events.length, eventsB: window.sims.B.events.length,
    endA: window.sims.A.body.at(-1), endB: window.sims.B.body.at(-1),
  };
}, { sky: SKY_CLAY, FINAL, inA: inputsA(), inB: inputsB(), B_START, T0, A_FRAMES, DT, bstart });
console.log("setup", JSON.stringify(setup));

const run = async (fr, N, fmt) => page.evaluate(({ fr, N, fmt }) => window.step3(fr, N, fmt), { fr, N, fmt });

if (process.argv.includes("--bench")) {
  await page.evaluate(() => window.joinRef(16));
  for (const n of [64, 128]) {
    for (const k of [120, A_FRAMES + 200]) {
      await run(tl.frames[k - 1], 8);
      const t = Date.now();
      for (let j = 0; j < 3; j++) await run(tl.frames[k + j], n);
      console.log(`N=${n} frame ${k} (${tl.frames[k].seg}${tl.frames[k].torch ? " torch" : ""}): ${((Date.now() - t) / 3).toFixed(0)} ms/frame`);
    }
  }
  await browser.close();
  process.exit(0);
}

if (process.argv.includes("--preview")) {
  const n = +(process.argv[process.argv.indexOf("--preview") + 1] || 8) || 8;
  const dir = path.join(here, "frames", "preview3");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  await page.evaluate((n) => window.joinRef(n), n);
  const info = [];
  const t = Date.now();
  for (let i = 0; i < tl.frames.length; i++) {
    const r = await run(tl.frames[i], n, "image/jpeg");
    await saveB64(path.join(dir, `p_${String(i).padStart(5, "0")}.jpg`), r.b64);
    info.push(r.info);
  }
  fs.writeFileSync(path.join(dir, "info.json"), JSON.stringify(info));
  console.log("preview done", ((Date.now() - t) / 1000).toFixed(0), "s");
  await browser.close();
  process.exit(0);
}

if (process.argv.includes("--check")) {
  // Shimmer check: same pose, time advancing (dust/water still move) vs time
  // frozen, at a B pose with the torch on, plus the F0 pose (torch off).
  const n = +(process.argv[process.argv.indexOf("--check") + 1] || 128) || 128;
  const res = await page.evaluate(async ({ n, T0 }) => {
    const diffSeries = async (render) => {
      const shots = [];
      for (let i = 0; i < 4; i++) {
        render(i);
        shots.push(bd.lumaStats());
      }
      const out = [];
      for (let i = 1; i < shots.length; i++) {
        let s = 0, m = 0;
        const a = shots[i - 1], b = shots[i];
        for (let k = 0; k < a.length; k++) {
          if ((k & 3) === 3) continue;
          const d = Math.abs(a[k] - b[k]);
          s += d;
          if (d > m) m = d;
        }
        out.push({ mean: +(s / (a.length * 0.75)).toFixed(4), max: m });
      }
      return out;
    };
    const B = window.sims.B, c = 4 * 200;
    const still = (steps, c, time, torch, reset) => bd.renderMoving({ time, samples: n, steps, center: c, open: c, close: c, adapt: window.meter ? { last: window.meter } : null, torch: torch ? { reset } : null });
    const r = {};
    bd.apply({ ...bd.FINAL_STATE, ...{ torch: true } });
    window.meter = null;
    still(B.steps, c, T0 + 30, true, true);
    window.meter = bd.readMeter();
    r.B_torch_time_frozen = await diffSeries(() => still(B.steps, c, T0 + 30, true, false));
    r.B_torch_time_running = await diffSeries((i) => still(B.steps, c, T0 + 30 + i / 30, true, false));
    bd.apply({ ...bd.FINAL_STATE, torch: false });
    r.F0_time_frozen = await diffSeries(() => still(window.sims.A.steps, 0, T0, false, false));
    return r;
  }, { n, T0 });
  console.log(JSON.stringify(res));
  fs.writeFileSync(path.join(here, "out", "stability_v3.json"), JSON.stringify({ samples: n, ...res }, null, 1));
  await browser.close();
  process.exit(0);
}

const N = +arg("--samples", 128);
const raw = path.join(here, "frames", "raw3");
fs.rmSync(raw, { recursive: true, force: true });
fs.mkdirSync(raw, { recursive: true });
const name = (i) => path.join(raw, `f_${String(i).padStart(5, "0")}.png`);
await saveB64(path.join(raw, "join_ref.png"), await page.evaluate((N) => window.joinRef(N), N));
const startMeter = await page.evaluate(() => window.meter);
const started = Date.now();
const pending = [];
const info = [];
for (let i = 0; i < tl.frames.length; i++) {
  const r = await run(tl.frames[i], N, "image/png");
  pending.push(saveB64(name(i), r.b64));
  info.push({ i, seg: tl.frames[i].seg, torch: tl.frames[i].torch, ...r.info });
  if (pending.length > 8) await pending.shift();
  if (i % 50 === 0) {
    const el = (Date.now() - started) / 1000;
    console.log(`frame ${i}/${tl.frames.length} ${el.toFixed(0)}s eta ${((el / (i + 1)) * (tl.frames.length - i - 1) / 60).toFixed(1)} min`, JSON.stringify(r.info));
  }
}
await Promise.all(pending);
const elapsed = (Date.now() - started) / 1000;
fs.writeFileSync(path.join(here, "frames", "segments3.json"), JSON.stringify({
  samples: N, shutter: "180deg (frame pose +-1/120 s)", bstart, renderSeconds: Math.round(elapsed), setup, startMeter,
  segments: tl.segments, total: tl.frames.length, info,
}, null, 1));
console.log("done", elapsed.toFixed(0), "s, samples", N);
await browser.close();
