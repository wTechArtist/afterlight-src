// v3 timeline: walkthrough appended after the v2 "Final" hold.
// Segment A "Walkthrough": the engine's own Walker/WalkMotion walks from the
// default spawn (== F0 camera) down into the drained pool, stops and slowly
// looks around. Segment B "Flashlight": dip to black, then the dark foyer
// behind the pool's far wall; the torch is switched on with the engine's
// own switch and the walker moves inward.
// Inputs are per output frame (1/30 s): forward/right in [-1,1] (keyboard or
// stick), lookX/lookY = mouse deltas in screen px (Walker scale 0.00215 rad/px).
import { T0, DT, FPS } from "./timeline2.mjs";
export { T0, DT, FPS };

export const A_FRAMES = 300; // 10.0 s
export const B_FRAMES = 450; // 15.0 s
export const DIP = 6; // frames faded to/from black on each side of the cut
export const V2_LAST_FINAL = 1785; // index of the last v2 "Final" hold frame (F0, T0)

// B starts in the foyer (the room behind the pool's far wall, entered through
// the hall -> foyer portal at z=-17.7) just in front of the infirmary door
// (portal z=-24.6, x -7.22..-5.58), looking into the dark infirmary.
export const B_START = { x: -6.4, z: -23.2, y: 0, yaw: 0.0, pitch: -0.06 };
export const B_TORCH_ON = 36; // frame index inside B when F is pressed

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// distribute `total` px over frames [a, b) with a sin^2 velocity bump
function pan(frames, key, a, b, total) {
  const n = b - a;
  const w = Array.from({ length: n }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / n) ** 2);
  const s = w.reduce((p, c) => p + c, 0);
  for (let i = 0; i < n; i++) frames[a + i][key] = (frames[a + i][key] ?? 0) + (total * w[i]) / s;
}
function hold(frames, key, a, b, value) {
  for (let i = a; i < b; i++) frames[i][key] = value;
}
// ramp an analog input (stick) from v0 to v1 over [a,b)
function ramp(frames, key, a, b, v0, v1) {
  for (let i = a; i < b; i++) frames[i][key] = v0 + (v1 - v0) * smooth((i - a + 1) / (b - a));
}

export function inputsA() {
  const f = Array.from({ length: A_FRAMES }, () => ({}));
  hold(f, "forward", 0, 196, 1); // W held from the first frame: real acceleration from rest
  pan(f, "lookX", 168, 232, -250); // slow look left, towards the sunlit windows
  pan(f, "lookY", 168, 232, -24); // ... and slightly up
  pan(f, "lookX", 240, 296, 430); // then across to the right (colonnade)
  pan(f, "lookY", 240, 296, 30);
  return f;
}

export function inputsB() {
  const f = Array.from({ length: B_FRAMES }, () => ({}));
  // stand in the dark doorway, press F at B_TORCH_ON, then walk in carefully
  // (analog stick, ~0.65 of walking speed) with a slow look around.
  ramp(f, "forward", 54, 78, 0, 0.55);
  hold(f, "forward", 78, 330, 0.55);
  ramp(f, "forward", 330, 354, 0.55, 0);
  pan(f, "lookX", 120, 196, -280); // look left (beds, curtain)
  pan(f, "lookY", 120, 196, 14);
  pan(f, "lookX", 214, 300, 500); // sweep to the right (medicine cabinet)
  pan(f, "lookY", 214, 300, -10);
  pan(f, "lookX", 318, 380, -220); // back towards the desk on the far wall
  pan(f, "lookY", 392, 446, -40); // slowly up to the hanging paper butterflies
  return f;
}

// Same schedule as the engine's own demo drips (main.js advanceFrame).
const DRIP_POS = [
  [-7.71, -2.645, -8.49],
  [-9.57, 0.025, -24.65],
  [4.2, 0.025, -28.45],
];
export function dripSchedule(start, end) {
  const out = [];
  let next = start + 1.5, n = 0;
  while (next < end) {
    out.push({ t: next, p: DRIP_POS[n % 3] });
    next = next + 1.63 + Math.sin(++n * 1.617) * 0.97;
  }
  return out;
}

// Output frames: A frame i (1..A_FRAMES) at scene time T0 + i*DT, camera =
// simulated pose after i frames. B frame j (0..B_FRAMES-1) continues the
// scene clock. Shutter 180 deg centred on the frame pose.
export function buildTimeline3() {
  const frames = [];
  for (let i = 1; i <= A_FRAMES; i++) frames.push({ seg: "A", label: "Walkthrough", i, time: T0 + i * DT, torch: false });
  for (let j = 0; j < B_FRAMES; j++)
    frames.push({ seg: "B", label: "Flashlight", i: j, time: T0 + (A_FRAMES + 1 + j) * DT, torch: j >= B_TORCH_ON, torchReset: j === B_TORCH_ON });
  const drips = dripSchedule(T0, T0 + (A_FRAMES + B_FRAMES + 2) * DT);
  for (const fr of frames) fr.drips = drips.filter((d) => d.t > fr.time - DT && d.t <= fr.time);
  return {
    frames,
    segments: [
      { label: "Walkthrough", start: 0, end: A_FRAMES },
      { label: "Flashlight", start: A_FRAMES, end: A_FRAMES + B_FRAMES },
    ],
  };
}
