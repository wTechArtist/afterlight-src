// v2 encode: frames/raw2 -> out/afterlight_breakdown.mp4 (+720p preview),
// contact sheet incl. mid-wipe frames, F0 diff and static-hold stability.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { here } from "./lib.mjs";

const seg = JSON.parse(fs.readFileSync(path.join(here, "frames", "segments2.json"), "utf8"));
const out = path.join(here, "out");
const contact = path.join(out, "contact");
fs.rmSync(contact, { recursive: true, force: true });
fs.mkdirSync(contact, { recursive: true });
const labelsDir = path.join(here, "frames", "labels2");
fs.mkdirSync(labelsDir, { recursive: true });
const raw = (i) => path.join(here, "frames", "raw2", `f_${String(i).padStart(5, "0")}.png`);
const ff = (args, opts = {}) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd: here, maxBuffer: 1 << 28, ...opts });

// 1) labels
const font = "C\\:/Windows/Fonts/segoeui.ttf";
const parts = seg.segments.map((s, i) => {
  const file = `frames/labels2/l${String(i).padStart(2, "0")}.txt`;
  fs.writeFileSync(path.join(here, file), s.label, "utf8");
  // Time based (t = n/30). With this ffmpeg build the frame counter `n` is not
  // usable on the RGBA PNG sequence (select=eq(n,..) never fires), which made
  // every label read as the last one in the first v2 encode.
  const ta = ((s.start - 0.5) / 30).toFixed(4), tb = ((s.end - 0.5) / 30).toFixed(4), t0 = (s.start / 30).toFixed(4);
  const alpha = `clip((t-${t0})*30/9\\,0\\,1)*0.88`;
  return `drawtext=fontfile='${font}':textfile='${file}':fontsize=26:fontcolor=white:alpha='${alpha}':shadowcolor=black@0.55:shadowx=1:shadowy=1:box=1:boxcolor=black@0.30:boxborderw=10:x=46:y=h-74:enable='between(t\\,${ta}\\,${tb})'`;
});
const fadeStart = ((seg.total - 15) / 30).toFixed(3);
fs.writeFileSync(path.join(here, "frames", "labels2.filter"), parts.join(",\n") + `,\nfade=t=out:st=${fadeStart}:d=0.5,format=yuv420p`);

// 2) encode master + 720p preview
const mp4 = path.join(out, "afterlight_breakdown.mp4");
const prev = path.join(out, "afterlight_breakdown_720p_preview.mp4");
ff(["-framerate", "30", "-i", "frames/raw2/f_%05d.png", "-/vf", "frames/labels2.filter", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", "30", mp4]);
console.log("master", (fs.statSync(mp4).size / 1e6).toFixed(1), "MB");
const passlog = path.join(here, "frames", "x264pass");
for (const pass of [1, 2])
  ff(["-i", mp4, "-vf", "scale=1280:720:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-b:v", "2700k", "-maxrate", "3500k", "-bufsize", "5400k", "-pass", String(pass), "-passlogfile", passlog, "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", ...(pass === 1 ? ["-f", "mp4", "NUL"] : [prev])]);
console.log("preview", (fs.statSync(prev).size / 1e6).toFixed(1), "MB");

// 3) contact frames from the master
const picks = [{ i: 0, name: "F0_opening" }];
seg.layers.forEach((l, i) => {
  if (l && seg.layers[i + 1] !== l) picks.push({ i, name: l.replace(/^\d+_/, "") });
});
for (const m of seg.mids) picks.push({ i: m, name: "mid_wipe_" + (seg.layers[m + 30] ?? "").replace(/^\d+_/, "") });
picks.push({ i: seg.lastBreakdownIndex + 45, name: "closing_loop" });
picks.sort((a, b) => a.i - b.i);
picks.forEach((p, k) => {
  const file = path.join(contact, `${String(k).padStart(2, "0")}_f${p.i}_${p.name}.png`);
  ff(["-i", mp4, "-vf", `select='between(t\\,${((p.i - 0.5) / 30).toFixed(4)}\\,${((p.i + 0.5) / 30).toFixed(4)})'`, "-frames:v", "1", file]);
});
const files = fs.readdirSync(contact).sort();
const listFile = path.join(here, "frames", "contact_list2.txt");
fs.writeFileSync(listFile, files.map((f) => `file '${path.join(contact, f).replace(/\\/g, "/")}'`).join("\n"));
const cols = 5, rows = Math.ceil(files.length / cols);
ff(["-f", "concat", "-safe", "0", "-i", listFile, "-vf", `scale=576:324,tile=${cols}x${rows}:padding=4:margin=4`, "-frames:v", "1", "-q:v", "3", path.join(out, "contact_sheet.jpg")]);
console.log("contact sheet", files.length);

// 4) numbers on the lossless frames
const rgb = (file) => ff(["-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer" });
const cmp = (a, b) => {
  let s = 0, m = 0, o = 0;
  for (let k = 0; k < a.length; k++) {
    const d = Math.abs(a[k] - b[k]);
    s += d;
    if (d > m) m = d;
    if (d > 2) o++;
  }
  return { mean: +(s / a.length).toFixed(4), max: m, over2: +(o / a.length).toFixed(6) };
};
const f0 = rgb(raw(0));
const report = { samples: seg.samples, renderSeconds: seg.renderSeconds, f0_vs_lastBreakdown: cmp(f0, rgb(raw(seg.lastBreakdownIndex))) };
// adjacent frames inside the final static hold (dust + water still animate)
const hold = [];
for (let i = seg.lastBreakdownIndex - 50; i < seg.lastBreakdownIndex; i += 10) hold.push(cmp(rgb(raw(i)), rgb(raw(i + 1))));
report.finalHold_adjacent_dust_on = hold;
const stab = path.join(out, "stability_v2.json");
if (fs.existsSync(stab)) report.controls = JSON.parse(fs.readFileSync(stab, "utf8"));
fs.writeFileSync(path.join(out, "f0_diff.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
