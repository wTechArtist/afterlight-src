// v2 offline renderer: every output frame is an accumulated supersampled still
// (N stratified sub-pixel jitters, time frozen within the frame).
//   node render2.mjs --bench            time per frame for N = 16/32/64
//   node render2.mjs --check [N]        stability numbers -> out/stability_v2.json
//   node render2.mjs [--samples N]      full render -> frames/raw2/f_%05d.png
import fs from "node:fs";
import path from "node:path";
import { openScene, saveB64, here } from "./lib.mjs";
import { buildTimeline, DT, T0, CLOSING_FRAMES, SKY_CLAY, FINAL, PUSH } from "./timeline2.mjs";

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? d : process.argv[i + 1] ?? d;
};
const N = +arg("--samples", 64);
const tl = buildTimeline();
console.log("frames", tl.frames.length, "breakdown", tl.breakdownFrames, "total", tl.totalFrames, "=", (tl.totalFrames / 30).toFixed(2), "s",
  "dual-state frames", tl.frames.filter((f) => f.mode !== "single").length);
const { browser, page, readyText } = await openScene();
console.log(readyText);

await page.evaluate(({ sky }) => {
  const A = window.afterlight;
  bd.apply({ skyClay: sky });
  bd.resetWalker();
  window.F0 = bd.getCamera();
  const [pitch, yaw] = window.F0.r;
  window.FWD = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  window.place = (c) => {
    if (c.mode === "push") {
      bd.setCamera({ p: window.F0.p.map((v, i) => v + window.FWD[i] * c.push), r: window.F0.r });
    } else bd.setCamera(window.F0);
  };
  window.step2 = async (fr, N) => {
    window.place(fr.cam);
    if (fr.clearDrips) bd.clearDrips();
    for (const d of fr.drips ?? []) bd.drop(d.p[0], d.p[1], d.p[2], d.t);
    if (fr.mode === "single") {
      bd.apply(fr.after);
      bd.renderStill(fr.time, N);
      return await bd.capture();
    }
    bd.compose({ before: fr.before, after: fr.after, time: fr.time, samples: N, mode: fr.mode, k: fr.k });
    return await bd.captureComp();
  };
}, { sky: SKY_CLAY });

if (process.argv.includes("--bench")) {
  for (const n of [16, 32, 64]) {
    const t = Date.now();
    for (let i = 0; i < 4; i++) await page.evaluate(({ fr, n }) => window.step2(fr, n).then((s) => s.length), { fr: tl.frames[0], n });
    console.log(`N=${n}: ${((Date.now() - t) / 4).toFixed(0)} ms/frame (single, incl. PNG)`);
  }
  const wf = tl.frames.find((f) => f.mode === "wipe");
  const t = Date.now();
  for (let i = 0; i < 2; i++) await page.evaluate(({ fr }) => window.step2(fr, 64).then((s) => s.length), { fr: wf });
  console.log(`N=64 wipe: ${((Date.now() - t) / 2).toFixed(0)} ms/frame`);
  await browser.close();
  process.exit(0);
}

if (process.argv.includes("--check")) {
  // Adjacent-frame mean abs difference at the static F0 camera, final state.
  const n = +(process.argv[process.argv.indexOf("--check") + 1] || N) || N;
  const diff = async (label, fn) => {
    const r = await page.evaluate(async ({ code }) => {
      const run = new Function("return (" + code + ")")();
      const frames = [];
      for (let i = 0; i < 4; i++) {
        await run(i);
        frames.push(bd.lumaStats());
      }
      const out = [];
      for (let i = 1; i < frames.length; i++) {
        let s = 0, m = 0;
        const a = frames[i - 1], b = frames[i];
        for (let k = 0; k < a.length; k++) {
          if ((k & 3) === 3) continue;
          const d = Math.abs(a[k] - b[k]);
          s += d;
          if (d > m) m = d;
        }
        out.push({ mean: +(s / (a.length * 0.75)).toFixed(4), max: m });
      }
      return out;
    }, { code: fn.toString() });
    console.log(label, JSON.stringify(r));
    return r;
  };
  const res = { samples: n };
  // v1 path: realtime TAA (halton + 0.73 history), engine grain tick, time advancing, converged first
  res.v1_taa_time_running_dust_on = await diff("v1 TAA, time running, dust on", `async (i) => { window.place({mode:'f0'}); bd.U2.bdTick.value = 7; if (i === 0) { bd.apply(${JSON.stringify(FINAL)}); afterlight.pipeline.reset(); for (let j = 60; j > 0; j--) bd.render(${T0} - j / 30, 1 / 30); } bd.render(${T0} + i / 30, 1 / 30); }`);
  res.v1_taa_time_frozen_dust_off = await diff("v1 TAA, time frozen, dust off", `async (i) => { window.place({mode:'f0'}); if (i === 0) { bd.apply({...${JSON.stringify(FINAL)}, dust: 0}); afterlight.pipeline.reset(); for (let j = 60; j > 0; j--) bd.render(${T0}, 1 / 30); } bd.render(${T0}, 1 / 30); }`);
  // v1-style converged TAA reference (engine default resolution of every pass)
  await page.evaluate(({ T0, FINAL }) => { window.place({ mode: "f0" }); bd.apply(FINAL); afterlight.pipeline.reset(); for (let j = 90; j >= 0; j--) bd.render(T0 - j / 30, 1 / 30); }, { T0, FINAL });
  await saveB64(path.join(here, "frames", "aa_v1_taa.png"), await page.evaluate(() => bd.capture()));
  if (!process.argv.includes("--lowatmo")) await page.evaluate(() => bd.offlineQuality());
  res.v2_time_running_dust_on = await diff("v2 still, time running, dust on", `async (i) => { window.place({mode:'f0'}); bd.apply(${JSON.stringify(FINAL)}); bd.renderStill(${T0} + i / 30, ${n}); }`);
  res.v2_time_running_dust_off = await diff("v2 still, time running, dust off", `async (i) => { window.place({mode:'f0'}); bd.apply({...${JSON.stringify(FINAL)}, dust: 0}); bd.renderStill(${T0} + i / 30, ${n}); }`);
  res.v2_time_frozen = await diff("v2 still, time frozen", `async (i) => { window.place({mode:'f0'}); bd.apply(${JSON.stringify(FINAL)}); bd.renderStill(${T0}, ${n}); }`);
  fs.writeFileSync(path.join(here, "out", "stability_v2.json"), JSON.stringify(res, null, 1));
  // AA reference still at F0 (v2)
  await page.evaluate(({ T0, FINAL, n }) => { window.place({ mode: "f0" }); bd.apply(FINAL); bd.renderStill(T0, n); }, { T0, FINAL, n });
  await saveB64(path.join(here, "frames", "aa_v2_still.png"), await page.evaluate(() => bd.capture()));
  await browser.close();
  process.exit(0);
}

const raw = path.join(here, "frames", "raw2");
fs.rmSync(raw, { recursive: true, force: true });
fs.mkdirSync(raw, { recursive: true });
const name = (i) => path.join(raw, `f_${String(i).padStart(5, "0")}.png`);
await page.evaluate(() => { bd.clearDrips(); bd.offlineQuality(); });
const started = Date.now();
const pending = [];
for (let i = 0; i < tl.frames.length; i++) {
  const b64 = await page.evaluate(({ fr, N }) => window.step2(fr, N), { fr: tl.frames[i], N });
  pending.push(saveB64(name(i), b64));
  if (pending.length > 8) await pending.shift();
  if (i % 100 === 0) {
    const el = (Date.now() - started) / 1000;
    console.log(`frame ${i}/${tl.frames.length} ${el.toFixed(0)}s eta ${((el / (i + 1)) * (tl.frames.length - i - 1) / 60).toFixed(1)} min`);
  }
}
await Promise.all(pending);
for (let k = 1; k <= CLOSING_FRAMES; k++) fs.copyFileSync(name(k), name(tl.frames.length - 1 + k));
const elapsed = (Date.now() - started) / 1000;
fs.writeFileSync(path.join(here, "frames", "segments2.json"), JSON.stringify({
  samples: N, renderSeconds: Math.round(elapsed), segments: tl.segments, lastBreakdownIndex: tl.lastBreakdownIndex, total: tl.totalFrames,
  layers: tl.frames.map((f) => (f.hold || f.mode === "single" && f.layer ? f.layer : null)),
  mids: tl.frames.map((f, i) => (f.mid ? i : -1)).filter((i) => i >= 0),
}, null, 1));
console.log("done", elapsed.toFixed(0), "s, samples", N);
await browser.close();
