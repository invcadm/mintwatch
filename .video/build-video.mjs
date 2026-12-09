import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FRAMES = path.join(ROOT, "frames");
const AUDIO = path.join(ROOT, "audio", "wav");
const CLIPS = path.join(ROOT, "clips");
const OUT = path.join(ROOT, "..", "demo", "mintwatch-demo.mp4");

const SCENES = [
  { key: "01-title", frame: "01-title.png", zoom: "out" },
  { key: "02-problem", frame: "02-problem.png", zoom: "in" },
  { key: "03-dashboard", frame: "03-dashboard.png", zoom: "out" },
  { key: "04-loop", frame: "04-loop.png", zoom: "in" },
  { key: "05-token", frame: "05-token.png", zoom: "out" },
  { key: "06-demo", frame: "06-demo.png", zoom: "in" },
  { key: "07-incident", frame: "07-incident.png", zoom: "out" },
  { key: "08-challenge", frame: "08-challenge.png", zoom: "in" },
  { key: "09-quote", frame: "09-quote.png", zoom: "out" },
  { key: "10-end", frame: "10-end.png", zoom: "in" },
];

const LEAD = 0.35;
const TAIL = 0.72;

function probe(file) {
  const result = spawnSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
    { encoding: "utf8" },
  );
  return Number(result.stdout.trim());
}

fs.mkdirSync(CLIPS, { recursive: true });
fs.mkdirSync(path.dirname(OUT), { recursive: true });

const manifest = [];
for (let index = 0; index < SCENES.length; index += 1) {
  const scene = SCENES[index];
  const audio = path.join(AUDIO, `${scene.key}.wav`);
  const image = path.join(FRAMES, scene.frame);
  const narration = probe(audio);
  const duration = Math.round((narration + LEAD + TAIL) * 100) / 100;
  const frames = Math.round(duration * 30);
  const zoomExpr =
    scene.zoom === "in"
      ? `1+0.055*on/${frames}`
      : `1.055-0.055*on/${frames}`;

  const filters = [
    "[0:v]scale=2400:1350:force_original_aspect_ratio=increase,crop=2400:1350",
    `zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=30`,
    `fade=t=in:st=0:d=0.3,fade=t=out:st=${(duration - 0.3).toFixed(2)}:d=0.3`,
    "format=yuv420p",
  ];
  const audioFilter = `adelay=${Math.round(LEAD * 1000)}|${Math.round(LEAD * 1000)},apad=whole_dur=${duration.toFixed(2)}`;

  const clip = path.join(CLIPS, `${scene.key}.mp4`);
  const args = [
    "-y",
    "-v", "error",
    "-loop", "1",
    "-framerate", "30",
    "-i", image,
    "-i", audio,
    "-filter_complex", `${filters.join(",")}[v];[1:a]${audioFilter}[a]`,
    "-map", "[v]",
    "-map", "[a]",
    "-t", duration.toFixed(2),
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "17",
    "-pix_fmt", "yuv420p",
    "-r", "30",
    "-c:a", "aac",
    "-b:a", "192k",
    "-ar", "48000",
    "-ac", "1",
    clip,
  ];
  const result = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (result.status !== 0) {
    console.error(result.stderr);
    process.exit(1);
  }
  console.log(`${scene.key}: ${duration.toFixed(2)}s`);
  manifest.push({ ...scene, duration });
}

const list = path.join(CLIPS, "list.txt");
fs.writeFileSync(
  list,
  manifest.map((scene) => `file '${path.join(CLIPS, `${scene.key}.mp4`).replace(/\\/g, "/")}'`).join("\n") + "\n",
);

const concat = spawnSync(
  "ffmpeg",
  ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", OUT],
  { encoding: "utf8" },
);
if (concat.status !== 0) {
  console.error(concat.stderr);
  process.exit(1);
}

const total = probe(OUT);
console.log(`output: ${OUT}`);
console.log(`duration: ${total.toFixed(2)}s (${Math.floor(total / 60)}:${String(Math.round(total % 60)).padStart(2, "0")})`);
