// v3 encode: v2 master up to the end of its "Final" hold (frames 0..1785,
// closing loop dropped) + the new walkthrough frames (frames/raw3), one
// libx264 CRF16 encode. New labels use the v2 drawtext style.
// Also: 720p preview (<30 MB), contact sheet of the new segments, join and
// stability numbers -> out/walk_check.json.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { here } from "./lib.mjs";
import { A_FRAMES, B_FRAMES, B_TORCH_ON, DIP, V2_LAST_FINAL } from "./timeline3.mjs";

const out = path.join(here, "out");
const seg = JSON.parse(fs.readFileSync(path.join(here, "frames", "segments3.json"), "utf8"));
const ff = (args, opts = {}) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd: here, maxBuffer: 1 << 28, ...opts });
const keep = V2_LAST_FINAL + 1; // v2 frames kept

// 0) keep v2 deliverables under _v2 names (once)
const v2 = path.join(out, "afterlight_breakdown_v2.mp4");
const v2prev = path.join(out, "afterlight_breakdown_720p_preview_v2.mp4");
if (!fs.existsSync(v2)) fs.renameSync(path.join(out, "afterlight_breakdown.mp4"), v2);
if (!fs.existsSync(v2prev) && fs.existsSync(path.join(out, "afterlight_breakdown_720p_preview.mp4")))
  fs.renameSync(path.join(out, "afterlight_breakdown_720p_preview.mp4"), v2prev);

// 1) labels (same drawtext style as encode2.mjs), per-part timelines start at 0
const font = "C\\:/Windows/Fonts/segoeui.ttf";
const labelsDir = path.join(here, "frames", "labels3");
fs.mkdirSync(labelsDir, { recursive: true });
const label = (i, text, n) => {
  const file = `frames/labels3/l${i}.txt`;
  fs.writeFileSync(path.join(here, file), text, "utf8");
  const alpha = `clip((t-0)*30/9\\,0\\,1)*0.88`;
  return `drawtext=fontfile='${font}':textfile='${file}':fontsize=26:fontcolor=white:alpha='${alpha}':shadowcolor=black@0.55:shadowx=1:shadowy=1:box=1:boxcolor=black@0.30:boxborderw=10:x=46:y=h-74:enable='between(t\\,0\\,${((n - 0.5) / 30).toFixed(4)})'`;
};
const d = (DIP / 30).toFixed(4);
const graph = [
  `[0:v]trim=end_frame=${keep},setpts=PTS-STARTPTS,format=yuv420p[v2]`,
  `[1:v]split=2[x][y]`,
  `[x]trim=end_frame=${A_FRAMES},setpts=PTS-STARTPTS,${label(0, "Walkthrough", A_FRAMES)},fade=t=out:st=${((A_FRAMES - DIP) / 30).toFixed(4)}:d=${d},format=yuv420p[wa]`,
  `[y]trim=start_frame=${A_FRAMES},setpts=PTS-STARTPTS,${label(1, "Flashlight", B_FRAMES)},fade=t=in:st=0:d=${d},fade=t=out:st=${((B_FRAMES - 15) / 30).toFixed(4)}:d=0.5,format=yuv420p[wb]`,
  `[v2][wa][wb]concat=n=3:v=1:a=0[v]`,
].join(";\n");
fs.writeFileSync(path.join(here, "frames", "graph3.txt"), graph);

// 2) master + 720p preview
const mp4 = path.join(out, "afterlight_breakdown.mp4");
const prev = path.join(out, "afterlight_breakdown_720p_preview.mp4");
let t = Date.now();
ff(["-i", v2, "-framerate", "30", "-i", "frames/raw3/f_%05d.png", "-/filter_complex", "frames/graph3.txt", "-map", "[v]", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", "30", mp4]);
console.log("master", (fs.statSync(mp4).size / 1e6).toFixed(1), "MB", ((Date.now() - t) / 1000).toFixed(0), "s");
const passlog = path.join(here, "frames", "x264pass3");
for (const pass of [1, 2])
  ff(["-i", mp4, "-vf", "scale=1280:720:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-b:v", "2400k", "-maxrate", "3200k", "-bufsize", "4800k", "-pass", String(pass), "-passlogfile", passlog, "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", ...(pass === 1 ? ["-f", "mp4", "NUL"] : [prev])]);
console.log("preview", (fs.statSync(prev).size / 1e6).toFixed(1), "MB");

// 3) contact sheet of the new segments (frames taken from the new master)
const contact = path.join(out, "contact_walk");
fs.rmSync(contact, { recursive: true, force: true });
fs.mkdirSync(contact, { recursive: true });
const A = (i) => keep + i, B = (j) => keep + A_FRAMES + j;
const picks = [
  [V2_LAST_FINAL, "v2_last_final"], [A(0), "join_first_walk"], [A(60), "walk_2s"], [A(120), "walk_4s"],
  [A(160), "pool_floor"], [A(205), "look_left"], [A(236), "look_left_hold"], [A(270), "look_right"],
  [A(A_FRAMES - 3), "dip_out"], [B(12), "dark_room"], [B(B_TORCH_ON), "torch_switch_on"], [B(B_TORCH_ON + 6), "torch_on"],
  [B(150), "walk_in_left"], [B(250), "sweep_right"], [B(340), "deep_in_room"], [B(B_FRAMES - 20), "end"],
];
picks.forEach(([i, nm], k) => {
  const file = path.join(contact, `${String(k).padStart(2, "0")}_f${i}_${nm}.png`);
  ff(["-i", mp4, "-vf", `select='between(t\\,${((i - 0.5) / 30).toFixed(4)}\\,${((i + 0.5) / 30).toFixed(4)})'`, "-frames:v", "1", file]);
});
const files = fs.readdirSync(contact).sort();
const listFile = path.join(here, "frames", "contact_list3.txt");
fs.writeFileSync(listFile, files.map((f) => `file '${path.join(contact, f).replace(/\\/g, "/")}'`).join("\n"));
ff(["-f", "concat", "-safe", "0", "-i", listFile, "-vf", "scale=480:270,tile=4x4:padding=4:margin=4", "-frames:v", "1", "-q:v", "3", path.join(out, "contact_sheet_walk.jpg")]);
console.log("contact sheet", files.length);

// 4) numbers
const rgbFile = (file) => ff(["-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer" });
const rgbAt = (video, i) => ff(["-i", video, "-vf", `select='between(t\\,${((i - 0.5) / 30).toFixed(4)}\\,${((i + 0.5) / 30).toFixed(4)})'`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer" });
const cmp = (a, b) => {
  let s = 0, m = 0, o = 0;
  for (let k = 0; k < a.length; k++) {
    const x = Math.abs(a[k] - b[k]);
    s += x;
    if (x > m) m = x;
    if (x > 2) o++;
  }
  return { mean: +(s / a.length).toFixed(4), max: m, over2: +(o / a.length).toFixed(6) };
};
const raw = (i) => path.join(here, "frames", "raw3", `f_${String(i).padStart(5, "0")}.png`);
const report = { samples: seg.samples, shutter: seg.shutter, renderSeconds: seg.renderSeconds, setup: seg.setup };
const v2Last = rgbAt(v2, V2_LAST_FINAL);
report.join = {
  v2master_lastFinal_vs_newRender_F0_lossless: cmp(v2Last, rgbFile(raw(0).replace("f_00000", "join_ref"))),
  newRender_F0_vs_firstWalkFrame_lossless: cmp(rgbFile(path.join(here, "frames", "raw3", "join_ref.png")), rgbFile(raw(0))),
  newMaster_lastFinal_vs_firstWalk: cmp(rgbAt(mp4, V2_LAST_FINAL), rgbAt(mp4, A(0))),
  newMaster_vs_v2master_lastFinal: cmp(rgbAt(mp4, V2_LAST_FINAL), v2Last),
};
// adjacent frames while standing still in the dark room (breathing only) and
// in the final look-around hold
const adj = (from, to) => {
  const r = [];
  for (let i = from; i < to; i += 3) r.push(cmp(rgbFile(raw(i)), rgbFile(raw(i + 1))));
  return r;
};
report.adjacent_B_standing_dark = adj(A_FRAMES + 8, A_FRAMES + 30);
report.adjacent_B_standing_torch = adj(A_FRAMES + 400, A_FRAMES + 430);
report.adjacent_A_walking = adj(60, 75);
const st = path.join(out, "stability_v3.json");
if (fs.existsSync(st)) report.static_pose_checks = JSON.parse(fs.readFileSync(st, "utf8"));
const torchFrames = seg.info.filter((f) => f.torch);
report.torch = {
  frames: torchFrames.length,
  minPower: Math.min(...torchFrames.map((f) => f.torchPower)),
  maxPower: Math.max(...torchFrames.map((f) => f.torchPower)),
  minFluxRendersPerFrame: Math.min(...torchFrames.map((f) => f.fluxRenders)),
  bounceTexturesSeen: [...new Set(torchFrames.map((f) => f.bounceTex))].length,
  firstFrames: torchFrames.slice(0, 4).map((f) => ({ i: f.i, p: f.torchPower, flux: f.fluxRenders, k: f.k })),
};
report.exposure = seg.info.filter((f, i) => i % 25 === 0).map((f) => [f.seg, f.i, f.k]);
fs.writeFileSync(path.join(out, "walk_check.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.join), JSON.stringify(report.torch));
