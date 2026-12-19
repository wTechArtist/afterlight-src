// Breakdown reel timeline: one entry per output frame (30 fps).
// Scene time: opening runs T0..T0+7; the breakdown runs T0-D..T0 so its last
// frame lands exactly on the opening's first frame (F0) in time, pose and state.
export const FPS = 30;
export const DT = 1 / FPS;
export const T0 = 100;
export const WARMUP = 90; // frames rendered (static, at F0 state) before F0

// Section slots (see window.bd.sectionNames; scree = 22)
const S = {
  shell: 0, basin: 1, roof: 2, gallery: 3, services: 4, squat: 5, poolProps: 6, annex: 7, north: 8,
  foyer: 9, lockers: 10, showers: 11, infirmary: 12, filtration: 13, rubble: 14, drifts: 15,
  overflow: 16, wreckage: 17, abandon: 18, leftovers: 19, marks: 20, yard: 21, scree: 22,
};
export const GEOMETRY_LAYERS = [
  { label: "+ Pool basin", sections: ["basin"], y: [-3.0, 0.1] },
  { label: "+ Roof vault & skylights", sections: ["roof"], y: [2.4, 12.3] },
  { label: "+ Gallery & colonnade", sections: ["gallery"], y: [-0.3, 9.2] },
  {
    label: "+ Side wings & service rooms",
    sections: ["services", "annex", "north", "foyer", "lockers", "showers", "infirmary", "filtration"],
    y: [-0.3, 4.8],
  },
  { label: "+ Courtyard & trees", sections: ["yard"], y: [-2.2, 20.2] },
  { label: "+ Pool props & furniture", sections: ["poolProps", "squat"], y: [-2.8, 5.9] },
  { label: "+ Rubble & collapse", sections: ["rubble", "drifts"], y: [-2.8, 1.9] },
  { label: "+ Debris, clutter & wall marks", sections: ["overflow", "wreckage", "abandon", "leftovers", "marks"], y: [-2.6, 7.5] },
  { label: "+ Scree (instanced stones)", sections: ["scree"], y: [-3.0, 2.5] },
];

// Look-dev states. Every key missing falls back to FINAL_STATE in layers.js.
export const SKY_CLAY = [1.5, 1.5, 1.5];
const CLAY = {
  clay: 1, clayGain: 1, edge: 0, flat: 1.0, sun: 0, indirect: 0, gi: 0, detail: 0, spec: 0, refl: 0,
  reflections: false, contact: 0, dust: 0, air: 0, halo: 0, bodycam: 0, grain: 0, fringe: 0,
  distort: 0, sharpness: 0, motion: 0, exposure: 0,
};
export const FINAL = {
  clay: 0, clayGain: 1, edge: 0, flat: 0.12, sun: 1, indirect: 1, gi: 1, detail: 1, spec: 1, refl: 1,
  reflections: true, contact: 1, dust: 1, air: 1, halo: 0.032, bodycam: 1, grain: 0.019, fringe: 62e-5,
  distort: 0.103, sharpness: 0.95, motion: 1, exposure: 0,
};
export const SHADING_LAYERS = [
  { label: "Albedo (base colour, unlit)", to: { clay: 0 } },
  { label: "Sun & shadows", to: { sun: 1, flat: 0.12 } },
  { label: "Baked sky light & contact shadows", to: { indirect: 1, contact: 1 } },
  { label: "Bounce light (GI)", to: { gi: 1 } },
  { label: "Surface detail (normal maps)", to: { detail: 1 } },
  { label: "Specular & roughness", to: { spec: 1 } },
  { label: "Volumetric light & air", to: { air: 1 } },
  { label: "Dust motes & drips", to: { dust: 1 }, drips: true },
  { label: "Bloom", to: { halo: 0.032 } },
  { label: "Reflections (planar & environment)", to: { refl: 1 }, set: { reflections: true } },
  {
    label: "Lens: bodycam, sharpen, grain",
    to: { bodycam: 1, grain: 0.019, fringe: 62e-5, distort: 0.103, sharpness: 0.95, motion: 1 },
  },
];

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerpState = (a, b, k) => {
  const o = { ...a };
  for (const key of Object.keys(b)) {
    if (typeof b[key] === "number" && typeof a[key] === "number") o[key] = a[key] + (b[key] - a[key]) * k;
    else o[key] = k < 0.5 ? a[key] : b[key];
  }
  return o;
};

// Same schedule as the engine's own demo drips (main.js advanceFrame).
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

export const OPENING_SEC = 7;
export const CLOSING_FRAMES = 90; // reused opening frames 1..90
const PUSH = 0.3; // metres of slow push-in over the opening

export function buildTimeline() {
  const frames = [];
  const segments = [];
  const seg = (label, from) => segments.push({ label, start: from, end: frames.length });

  // A) Opening, final look, idle body sway + slow push-in, demo drips.
  let start = frames.length;
  const openDrips = dripSchedule(T0, T0 + OPENING_SEC + 1);
  for (let f = 0; f < OPENING_SEC * FPS; f++) {
    const t = T0 + f * DT;
    const u = f / (OPENING_SEC * FPS);
    frames.push({
      seg: "opening",
      time: t,
      state: FINAL,
      cam: { mode: f === 0 ? "f0" : "idle", push: PUSH * u * u },
      drips: openDrips.filter((d) => d.t > t - DT && d.t <= t),
    });
  }
  seg("Final render", start);

  // B) Transition to clay with every section visible; camera eases back to F0.
  start = frames.length;
  const transN = 1.0 * FPS;
  for (let f = 1; f <= transN; f++) {
    const k = smooth(f / transN);
    frames.push({
      seg: "transition",
      time: T0 + OPENING_SEC * 1 + (f - 1) * DT,
      state: { ...lerpState(FINAL, CLAY, k), reflections: k < 0.6 },
      cam: { mode: "toF0", k },
      drips: [],
    });
  }
  seg("Breakdown", start);

  // Breakdown proper: fixed F0 camera; build up the cumulative state.
  const bd = [];
  const hiddenAll = {};
  for (const n of Object.keys(S)) if (n !== "shell") hiddenAll[S[n]] = 1e4;
  // C) strip everything except the shell, top-down
  const stripN = 1.0 * FPS;
  for (let f = 1; f <= stripN; f++) {
    const y = 20.5 - (20.5 + 3.2) * smooth(f / stripN);
    const reveal = {};
    for (const k of Object.keys(hiddenAll)) reveal[k] = y;
    bd.push({ seg: "strip", state: { ...CLAY, edge: 1.2, reveal }, label: "Blockout · Shell" });
  }
  const hidden = {};
  for (const k of Object.keys(hiddenAll)) hidden[k] = -1e4;
  for (let f = 0; f < 1.5 * FPS; f++) bd.push({ state: { ...CLAY, edge: 1.2, reveal: { ...hidden } }, label: "Blockout · Shell", hold: true, layer: "01_blockout_shell" });
  // D) geometry layers
  GEOMETRY_LAYERS.forEach((L, i) => {
    const sweepN = 1.0 * FPS, holdN = 1.3 * FPS;
    for (let f = 1; f <= sweepN + holdN; f++) {
      const k = smooth(Math.min(1, f / sweepN));
      const y = L.y[0] + (L.y[1] - L.y[0]) * k;
      for (const n of L.sections) hidden[S[n]] = f >= sweepN ? 1e4 : y;
      bd.push({ state: { ...CLAY, edge: 1.2, reveal: { ...hidden } }, label: L.label, hold: f > sweepN, layer: `${String(i + 2).padStart(2, "0")}_${slug(L.label)}` });
    }
  });
  // E) shading layers
  let cur = { ...CLAY };
  const nGeo = GEOMETRY_LAYERS.length + 1;
  SHADING_LAYERS.forEach((L, i) => {
    const fadeN = 0.8 * FPS, holdN = 2.2 * FPS;
    const from = { ...cur, ...(L.set ?? {}) };
    const to = { ...from, ...L.to };
    for (let f = 1; f <= fadeN + holdN; f++) {
      const k = smooth(Math.min(1, f / fadeN));
      bd.push({ state: lerpState(from, to, k), label: L.label, hold: f > fadeN, layer: `${String(nGeo + i + 1).padStart(2, "0")}_${slug(L.label)}`, dripsOn: !!cur.__drips || !!L.drips });
    }
    cur = { ...to, __drips: cur.__drips || L.drips };
  });
  // F) final hold
  for (let f = 0; f < 4.5 * FPS; f++) bd.push({ state: FINAL, label: "Final", hold: true, layer: `${String(nGeo + SHADING_LAYERS.length + 1).padStart(2, "0")}_final`, dripsOn: true });

  // times: last breakdown frame == T0
  const n = bd.length;
  const firstDripT = T0 - (n - 1) * DT + bd.findIndex((b) => b.dripsOn) * DT;
  const bdDrips = dripSchedule(firstDripT - 1.5, T0 - 3.0);
  bd.forEach((b, i) => {
    b.time = T0 - (n - 1 - i) * DT;
    b.cam = { mode: "f0" };
    b.drips = b.dripsOn ? bdDrips.filter((d) => d.t > b.time - DT && d.t <= b.time) : [];
    b.seg = "breakdown";
    if (b.state.__drips !== undefined) {
      b.state = { ...b.state };
      delete b.state.__drips;
    }
  });
  const bdStart = frames.length;
  frames.push(...bd);
  // label segments for drawtext (merge consecutive equal labels)
  let runStart = bdStart;
  for (let i = bdStart + 1; i <= frames.length; i++) {
    if (i === frames.length || frames[i].label !== frames[runStart].label) {
      segments.push({ label: frames[runStart].label, start: runStart, end: i });
      runStart = i;
    }
  }
  // G) closing: reuse opening frames 1..CLOSING_FRAMES
  segments.push({ label: "Final render", start: frames.length, end: frames.length + CLOSING_FRAMES });
  return { frames, segments, breakdownFrames: n, lastBreakdownIndex: frames.length - 1, totalFrames: frames.length + CLOSING_FRAMES };
}

function slug(s) {
  return s.replace(/^\+\s*/, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
