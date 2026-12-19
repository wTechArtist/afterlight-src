// Encode frames/raw -> out/afterlight_breakdown.mp4 with layer labels,
// extract one contact frame per layer, build the contact sheet and measure
// the last breakdown frame against F0.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { here } from "./lib.mjs";

const seg = JSON.parse(fs.readFileSync(path.join(here, "frames", "segments.json"), "utf8"));
const out = path.join(here, "out");
const contact = path.join(out, "contact");
fs.mkdirSync(contact, { recursive: true });
for (const f of fs.readdirSync(contact)) fs.rmSync(path.join(contact, f));
const labelsDir = path.join(here, "frames", "labels");
fs.mkdirSync(labelsDir, { recursive: true });
const raw = (i) => path.join(here, "frames", "raw", `f_${String(i).padStart(5, "0")}.png`);
const ff = (args, opts = {}) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd: here, maxBuffer: 1 << 28, ...opts });

// 1) label filter script
const font = "C\\:/Windows/Fonts/segoeui.ttf";
const parts = seg.segments.map((s, i) => {
  const file = `frames/labels/l${String(i).padStart(2, "0")}.txt`;
  fs.writeFileSync(path.join(here, file), s.label, "utf8");
  const a = s.start, b = s.end - 1;
  // short fade-in of each label
  const alpha = `min(0.88\\,(n-${a})/9*0.88)`;
  return `drawtext=fontfile='${font}':textfile='${file}':fontsize=26:fontcolor=white:alpha='${alpha}':shadowcolor=black@0.55:shadowx=1:shadowy=1:box=1:boxcolor=black@0.30:boxborderw=10:x=46:y=h-74:enable='between(n\\,${a}\\,${b})'`;
});
const total = seg.total;
const fadeStart = ((total - 15) / 30).toFixed(3);
const filter = parts.join(",\n") + `,\nfade=t=out:st=${fadeStart}:d=0.5,format=yuv420p`;
fs.writeFileSync(path.join(here, "frames", "labels.filter"), filter);

// 2) encode
const mp4 = path.join(out, "afterlight_breakdown.mp4");
ff(["-framerate", "30", "-i", "frames/raw/f_%05d.png", "-/vf", "frames/labels.filter", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", "30", mp4]);
console.log("encoded", mp4, (fs.statSync(mp4).size / 1e6).toFixed(1), "MB");

// 3) contact frames: last frame of every layer (+ F0 and the final breakdown frame), taken from the encoded video
const picks = [{ i: 0, name: "00_F0_opening" }];
seg.layers.forEach((l, i) => {
  if (l && seg.layers[i + 1] !== l) picks.push({ i, name: l });
});
if (picks.at(-1).i === seg.lastBreakdownIndex) picks.at(-1).name += "_last_breakdown_frame";
else picks.push({ i: seg.lastBreakdownIndex, name: "99_last_breakdown_frame" });
picks.push({ i: 105, name: "opening_mid" }, { i: seg.lastBreakdownIndex + 45, name: "closing_loop" });
for (const p of picks) {
  const name = `${String(picks.indexOf(p)).padStart(2, "0")}_f${p.i}_${p.name.replace(/^\d+_/, "")}.png`;
  ff(["-i", mp4, "-vf", `select=eq(n\\,${p.i})`, "-frames:v", "1", path.join(contact, name)]);
}
const files = fs.readdirSync(contact).sort();
const listFile = path.join(here, "frames", "contact_list.txt");
fs.writeFileSync(listFile, files.map((f) => `file '${path.join(contact, f).replace(/\\/g, "/")}'`).join("\n"));
const cols = 5, rows = Math.ceil(files.length / cols);
ff(["-f", "concat", "-safe", "0", "-i", listFile, "-vf", `scale=576:324,tile=${cols}x${rows}:padding=4:margin=4`, "-frames:v", "1", "-q:v", "3", path.join(out, "contact_sheet.jpg")]);
console.log("contact sheet", files.length, "frames");

// 4) F0 vs last breakdown frame (raw lossless PNGs, before labels / encoding)
const rgb = (file) => ff(["-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer" });
const a = rgb(raw(0)), b = rgb(raw(seg.lastBreakdownIndex));
let sum = 0, max = 0, over2 = 0;
for (let k = 0; k < a.length; k++) {
  const d = Math.abs(a[k] - b[k]);
  sum += d;
  if (d > max) max = d;
  if (d > 2) over2++;
}
const report = {
  f0: "frames/raw/f_00000.png",
  last: `frames/raw/f_${String(seg.lastBreakdownIndex).padStart(5, "0")}.png`,
  meanAbsDiff: +(sum / a.length).toFixed(4),
  maxAbsDiff: max,
  fractionChannelsOver2: +(over2 / a.length).toFixed(6),
};
// also F0 vs the same frame in the encoded mp4 for reference
fs.writeFileSync(path.join(out, "f0_diff.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
