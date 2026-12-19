// v2 timeline: hard-cut blockout layers, left-to-right wipes for look-dev
// layers, no handheld sway. Every frame is rendered as an accumulated still.
// Frame kinds: { mode: "single", after } | { mode: "wipe"|"fade", before, after, k }.
import { GEOMETRY_LAYERS, SHADING_LAYERS, FINAL, SKY_CLAY, FPS, DT, T0 } from "./timeline.mjs";
export { SKY_CLAY, FPS, DT, T0, FINAL };

const S = {
  shell: 0, basin: 1, roof: 2, gallery: 3, services: 4, squat: 5, poolProps: 6, annex: 7, north: 8,
  foyer: 9, lockers: 10, showers: 11, infirmary: 12, filtration: 13, rubble: 14, drifts: 15,
  overflow: 16, wreckage: 17, abandon: 18, leftovers: 19, marks: 20, yard: 21, scree: 22,
};
const CLAY = {
  clay: 1, clayGain: 1, edge: 0, flat: 1.0, sun: 0, indirect: 0, gi: 0, detail: 0, spec: 0, refl: 0,
  reflections: false, contact: 0, dust: 0, air: 0, halo: 0, bodycam: 0, grain: 0, fringe: 0,
  distort: 0, sharpness: 0, motion: 0, exposure: 0,
};
export const OPENING_SEC = 7;
export const CLOSING_FRAMES = 90;
export const PUSH = 0.3; // metres, ease-in-out over the opening
const GEO_HOLD = 1.8, WIPE = 1.35, HOLD = 1.5, FINAL_HOLD = 2.0;

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// mostly linear with a light ease at both ends
const wipeEase = (x) => 0.65 * x + 0.35 * smooth(x);

const DRIP_POS = [
  [-7.71, -2.645, -8.49],
  [-9.57, 0.025, -24.65],
  [4.2, 0.025, -28.45],
];
function dripSchedule(start, end) {
  const out = [];
  let next = start + 1.5, n = 0;
  while (next < end) {
    out.push({ t: next, p: DRIP_POS[n % 3] });
    next = next + 1.63 + Math.sin(++n * 1.617) * 0.97;
  }
  return out;
}
const slug = (s) => s.replace(/^\+\s*/, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export function buildTimeline() {
  const frames = [];
  // A) opening: final look, smooth push-in only (no body sway)
  const openN = OPENING_SEC * FPS;
  const openDrips = dripSchedule(T0, T0 + OPENING_SEC + 1);
  for (let f = 0; f < openN; f++) {
    const t = T0 + f * DT;
    frames.push({
      seg: "opening", label: "Final render", time: t, mode: "single", after: FINAL,
      cam: { mode: "push", push: PUSH * smooth(f / openN) },
      drips: openDrips.filter((d) => d.t > t - DT && d.t <= t),
    });
  }
  const lastPush = PUSH * smooth((openN - 1) / openN);

  // Breakdown frames (scene time assigned afterwards so the last == T0)
  const bd = [];
  const hidden = {};
  for (const n of Object.keys(S)) if (n !== "shell") hidden[S[n]] = -1e4;
  // B) cross-fade final -> clay shell while the camera eases back to F0
  const transN = 1.0 * FPS;
  for (let f = 1; f <= transN; f++) {
    const k = smooth(f / transN);
    bd.push({
      label: "Breakdown", mode: "fade", k, before: FINAL, after: { ...CLAY, reveal: { ...hidden } },
      cam: { mode: "push", push: lastPush * (1 - k) },
    });
  }
  // C) blockout: shell, then each geometry layer appears instantly
  for (let f = 0; f < GEO_HOLD * FPS; f++)
    bd.push({ label: "Blockout · Shell", mode: "single", after: { ...CLAY, reveal: { ...hidden } }, layer: "01_blockout_shell" });
  GEOMETRY_LAYERS.forEach((L, i) => {
    for (const n of L.sections) delete hidden[S[n]];
    const reveal = { ...hidden };
    for (let f = 0; f < GEO_HOLD * FPS; f++)
      bd.push({ label: L.label, mode: "single", after: { ...CLAY, reveal }, layer: `${String(i + 2).padStart(2, "0")}_${slug(L.label)}` });
  });
  // D) look-dev layers: left-to-right wipe (after on the left) + hold
  let cur = { ...CLAY };
  const nGeo = GEOMETRY_LAYERS.length + 1;
  let dripsFrom = -1;
  SHADING_LAYERS.forEach((L, i) => {
    const before = { ...cur };
    const after = { ...cur, ...(L.set ?? {}), ...L.to };
    const layer = `${String(nGeo + i + 1).padStart(2, "0")}_${slug(L.label)}`;
    if (L.drips && dripsFrom < 0) dripsFrom = bd.length;
    const wipeN = Math.round(WIPE * FPS);
    for (let f = 1; f <= wipeN; f++) {
      const k = wipeEase(f / wipeN);
      bd.push({ label: L.label, mode: k >= 1 ? "single" : "wipe", k, before, after, layer, mid: f === Math.round(wipeN / 2) });
    }
    for (let f = 0; f < HOLD * FPS; f++) bd.push({ label: L.label, mode: "single", after, layer, hold: true });
    cur = after;
  });
  // E) final hold
  for (let f = 0; f < FINAL_HOLD * FPS; f++)
    bd.push({ label: "Final", mode: "single", after: FINAL, layer: `${String(nGeo + SHADING_LAYERS.length + 1).padStart(2, "0")}_final`, hold: true });

  const n = bd.length;
  const firstDripT = T0 - (n - 1 - dripsFrom) * DT;
  const bdDrips = dripSchedule(firstDripT - 1.5, T0 - 3.0);
  bd.forEach((b, i) => {
    b.seg = "breakdown";
    b.time = T0 - (n - 1 - i) * DT;
    b.cam ??= { mode: "f0" };
    b.drips = i >= dripsFrom ? bdDrips.filter((d) => d.t > b.time - DT && d.t <= b.time) : [];
    b.clearDrips = i === 0 || b.time >= T0 - 0.2 - 1e-9;
  });
  frames.push(...bd);

  const segments = [];
  let runStart = 0;
  for (let i = 1; i <= frames.length; i++) {
    if (i === frames.length || frames[i].label !== frames[runStart].label) {
      segments.push({ label: frames[runStart].label, start: runStart, end: i });
      runStart = i;
    }
  }
  segments.push({ label: "Final render", start: frames.length, end: frames.length + CLOSING_FRAMES });
  return { frames, segments, breakdownFrames: n, lastBreakdownIndex: frames.length - 1, totalFrames: frames.length + CLOSING_FRAMES };
}
