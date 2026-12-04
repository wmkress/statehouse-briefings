import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import JSZip from "jszip";
import { briefingFileSchema } from "../src/shared/briefing.js";
import { toPlainText } from "../src/server/services/html.js";
import { simpleDocx, simplePdf } from "./documents.js";

const exec = promisify(execFile);
const root = path.resolve("examples/packet-src");
const destination = path.resolve("examples/sample-packet.zip");

async function speak(text: string, file: string): Promise<void> {
  const wav = `${file}.wav`;
  await exec("espeak-ng", ["-s", "148", "-v", "en-us", "-w", wav, text.slice(0, 800)]);
  await exec("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-codec:a", "libmp3lame", "-qscale:a", "7", file]);
  await rm(wav, { force: true });
}

const names = (await readdir(root)).filter((name) => name.endsWith(".json")).sort();
if (names.length === 0) throw new Error("No JSON files in examples/packet-src.");

const work = await mkdtemp(path.join(tmpdir(), "statehouse-packet-"));
const zip = new JSZip();

for (const name of names) {
  const raw = JSON.parse(await readFile(path.join(root, name), "utf8"));
  const briefing = briefingFileSchema.parse(raw);
  zip.file(name, JSON.stringify(raw, null, 2));
  const lines = [
    briefing.title,
    "SAMPLE DOCUMENT — placeholder text, not a hearing record.",
    briefing.body,
    ...briefing.summary_bullets,
  ];
  if (briefing.pdf_file) {
    const pdf = simplePdf(lines);
    await writeFile(path.join(work, briefing.pdf_file), pdf);
    zip.file(briefing.pdf_file, pdf);
  }
  if (briefing.docx_file) {
    const docx = await simpleDocx(lines);
    await writeFile(path.join(work, briefing.docx_file), docx);
    zip.file(briefing.docx_file, docx);
  }
  if (briefing.summary_audio) {
    const text = `Sample narration. ${briefing.title}. ${briefing.summary_bullets.join(" ")}`;
    const file = path.join(work, briefing.summary_audio);
    await speak(text, file);
    zip.file(briefing.summary_audio, await readFile(file));
  }
  if (briefing.full_audio) {
    const text = `Sample narration of the full placeholder note. ${briefing.title}. ${toPlainText(briefing.body_html)}`;
    const file = path.join(work, briefing.full_audio);
    await speak(text, file);
    zip.file(briefing.full_audio, await readFile(file));
  }
}

await writeFile(destination, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
await rm(work, { recursive: true, force: true });
console.log(`Wrote ${destination}`);
