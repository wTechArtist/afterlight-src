// Offline frame renderer for the breakdown reel.
//   node render.mjs --stills   one still per layer (tuning), frames/stills/
//   node render.mjs            every frame, frames/raw/f_00000.png ...
import fs from "node:fs";
import path from "node:path";
import { openScene, saveB64, here } from "./lib.mjs";
import { buildTimeline, DT, T0, WARMUP, CLOSING_FRAMES, SKY_CLAY } from "./timeline.mjs";

const stillsMode = process.argv.includes("--stills");
const tl = buildTimeline();
console.log("frames", tl.frames.length, "breakdown", tl.breakdownFrames, "total with closing", tl.totalFrames, "=", (tl.totalFrames / 30).toFixed(2), "s");
const { browser, page, readyText } = await openScene();
console.log(readyText);
await page.evaluate((sky) => bd.apply({ skyClay: sky }), SKY_CLAY);

// In-page per-frame step: camera, drips, state, render.
await page.evaluate(({ T0, WARMUP, DT }) => {
  const A = window.afterlight;
  bd.resetWalker();
  window.F0 = bd.getCamera();
  const [pitch, yaw] = window.F0.r;
  window.FWD = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  window.step = (fr, opts = {}) => {
    const c = fr.cam;
    if (c.mode === "f0") bd.setCamera(window.F0);
    else if (c.mode === "idle") {
      bd.idle(DT);
      A.camera.position.x += window.FWD[0] * c.push;
      A.camera.position.y += window.FWD[1] * c.push;
      A.camera.position.z += window.FWD[2] * c.push;
      A.camera.updateMatrixWorld();
      window.LASTCAM = bd.getCamera();
    } else if (c.mode === "toF0") {
      const a = window.LASTCAM, b = window.F0, k = c.k;
      bd.setCamera({ p: a.p.map((v, i) => v + (b.p[i] - v) * k), r: a.r.map((v, i) => v + (b.r[i] - v) * k) });
    }
    if (opts.clearDrips) bd.clearDrips();
    for (const d of fr.drips ?? []) bd.drop(d.p[0], d.p[1], d.p[2], d.t);
    bd.apply(fr.state);
    bd.render(fr.time, DT);
  };
  window.warm = (state, time, n, reset = true) => {
    bd.apply(state);
    if (reset) A.pipeline.reset();
    for (let i = n; i >= 1; i--) bd.render(time - i * DT, DT);
  };
}, { T0, WARMUP, DT });

if (stillsMode) {
  const out = path.join(here, "frames", "stills");
  fs.mkdirSync(out, { recursive: true });
  const picks = [];
  tl.frames.forEach((f, i) => {
    const next = tl.frames[i + 1];
    if (f.layer && (!next || next.layer !== f.layer)) picks.push(f);
  });
  for (const f of picks) {
    await page.evaluate((f) => {
      bd.setCamera(window.F0);
      bd.clearDrips();
      window.warm(f.state, f.time, 60);
      window.step({ ...f, drips: [] });
    }, f);
    await saveB64(path.join(out, f.layer + ".png"), await page.evaluate(() => bd.capture()));
    console.log("still", f.layer);
  }
  await browser.close();
  process.exit(0);
}

const raw = path.join(here, "frames", "raw");
fs.rmSync(raw, { recursive: true, force: true });
fs.mkdirSync(raw, { recursive: true });
const name = (i) => path.join(raw, `f_${String(i).padStart(5, "0")}.png`);

// Warm-up at F0 so frame 0 is a converged image (TAA + auto exposure).
const f0frame = await page.evaluate(({ T0, WARMUP, FINAL }) => {
  bd.setCamera(window.F0);
  bd.clearDrips();
  window.warm(FINAL, T0, WARMUP);
  return afterlight.pipeline.frame;
}, { T0, WARMUP, FINAL: tl.frames[0].state });
console.log("F0 pipeline frame index", f0frame);

const started = Date.now();
const firstBd = tl.frames.findIndex((f) => f.seg === "breakdown");
const pending = [];
for (let i = 0; i < tl.frames.length; i++) {
  const f = tl.frames[i];
  const opts = {};
  if (i === firstBd) {
    opts.clearDrips = true;
    // Align the jitter/sequence counter: the last breakdown frame renders with
    // the same pipeline.frame (mod 1024) as F0.
    const target = 4096 + f0frame - (tl.frames.length - 1 - i);
    await page.evaluate((v) => (bd.frame = v), target);
  }
  if (f.seg === "breakdown" && f.time >= T0 - 0.2 - 1e-9) opts.clearDrips = true;
  const b64 = await page.evaluate(async ({ f, opts }) => {
    window.step(f, opts);
    return await bd.capture();
  }, { f, opts });
  pending.push(saveB64(name(i), b64));
  if (pending.length > 8) await pending.shift();
  if (i % 100 === 0) console.log(`frame ${i}/${tl.frames.length} ${((Date.now() - started) / 1000).toFixed(0)}s pipelineFrame=${await page.evaluate(() => bd.frame)}`);
}
await Promise.all(pending);
console.log("last breakdown frame pipeline index (after render)", await page.evaluate(() => bd.frame));
// G) closing: copy opening frames 1..CLOSING_FRAMES
for (let k = 1; k <= CLOSING_FRAMES; k++) fs.copyFileSync(name(k), name(tl.frames.length - 1 + k));
fs.writeFileSync(path.join(here, "frames", "segments.json"), JSON.stringify({ segments: tl.segments, lastBreakdownIndex: tl.lastBreakdownIndex, total: tl.totalFrames, layers: tl.frames.map((f) => f.layer ?? null) }, null, 1));
console.log("done", ((Date.now() - started) / 1000).toFixed(0), "s");
await browser.close();
