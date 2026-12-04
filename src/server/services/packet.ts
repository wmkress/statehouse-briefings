import { and, eq } from "drizzle-orm";
import JSZip from "jszip";
import { briefingFileSchema, formatZodError, type BriefingFile } from "../../shared/briefing.js";
import type { AppDb } from "../db/client.js";
import { briefings, weeks } from "../db/schema.js";
import { prepareBriefingHtml, toPlainText } from "./html.js";
import type { StorageAdapter } from "./storage.js";
import { contentTypeFor } from "./storage.js";

export type PacketError = { file: string; message: string };

type ZipEntry = { name: string; data: Buffer };

const MAX_FILES = 80;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

function baseName(name: string): string {
  const parts = name.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? name;
}

export async function readPacketZip(buffer: Buffer): Promise<{ entries: ZipEntry[] } | { error: string }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return { error: "That file is not a zip archive the desk can read." };
  }
  const entries: ZipEntry[] = [];
  const files = Object.values(zip.files).filter((file) => !file.dir);
  if (files.length > MAX_FILES) {
    return { error: `A packet may contain at most ${MAX_FILES} files.` };
  }
  for (const file of files) {
    const name = file.name.replace(/\\/g, "/");
    if (name.startsWith("__MACOSX/") || baseName(name).startsWith(".")) continue;
    if (name.includes("..")) {
      return { error: `${name} is not a safe path.` };
    }
    const data = await file.async("nodebuffer");
    if (data.length > MAX_FILE_BYTES) {
      return { error: `${baseName(name)} is larger than 25 MB.` };
    }
    entries.push({ name: baseName(name), data });
  }
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.name)) {
      return { error: `${entry.name} appears more than once. File names must be unique.` };
    }
    seen.add(entry.name);
  }
  return { entries };
}

function findEntry(entries: ZipEntry[], filename: string | undefined): ZipEntry | undefined {
  if (!filename) return undefined;
  return entries.find((entry) => entry.name === filename);
}

export async function importPacket(
  db: AppDb,
  storage: StorageAdapter,
  buffer: Buffer,
): Promise<
  | { ok: true; weekOf: string; briefingIds: string[]; status: "draft" | "published" }
  | { ok: false; errors: PacketError[] }
> {
  const opened = await readPacketZip(buffer);
  if ("error" in opened) return { ok: false, errors: [{ file: "packet.zip", message: opened.error }] };

  const jsonEntries = opened.entries.filter((entry) => entry.name.toLowerCase().endsWith(".json"));
  if (jsonEntries.length === 0) {
    return { ok: false, errors: [{ file: "packet.zip", message: "The zip needs one JSON file per briefing." }] };
  }

  const errors: PacketError[] = [];
  const parsed: { file: BriefingFile; sourceName: string }[] = [];
  for (const entry of jsonEntries) {
    let raw: unknown;
    try {
      raw = JSON.parse(entry.data.toString("utf8"));
    } catch (error) {
      errors.push({
        file: entry.name,
        message: error instanceof SyntaxError ? `Invalid JSON: ${error.message}` : "Invalid JSON",
      });
      continue;
    }
    const result = briefingFileSchema.safeParse(raw);
    if (!result.success) {
      errors.push({ file: entry.name, message: formatZodError(result.error) });
      continue;
    }
    parsed.push({ file: result.data, sourceName: entry.name });
  }
  if (errors.length > 0) return { ok: false, errors };

  const weekValues = new Set(parsed.map((item) => item.file.week_of));
  if (weekValues.size !== 1) {
    return {
      ok: false,
      errors: [{ file: "packet.zip", message: "A packet must contain a single week_of." }],
    };
  }
  const ids = parsed.map((item) => item.file.id);
  if (new Set(ids).size !== ids.length) {
    return { ok: false, errors: [{ file: "packet.zip", message: "Two briefings use the same id." }] };
  }

  for (const item of parsed) {
    for (const field of ["docx_file", "pdf_file", "summary_audio", "full_audio"] as const) {
      const filename = item.file[field];
      if (filename && !findEntry(opened.entries, filename)) {
        errors.push({ file: item.sourceName, message: `${field} refers to ${filename}, which is not in the zip.` });
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  const weekOf = parsed[0].file.week_of;
  const existingWeek = await db.select().from(weeks).where(eq(weeks.weekOf, weekOf));
  const status = existingWeek[0]?.status ?? "draft";
  const previous = await db.select().from(briefings).where(eq(briefings.weekOf, weekOf));
  const previousKeys = previous.flatMap((row) =>
    [row.docxKey, row.pdfKey, row.summaryAudioKey, row.fullAudioKey].filter((key): key is string => Boolean(key)),
  );

  const written: string[] = [];
  const rows: Array<typeof briefings.$inferInsert> = [];
  try {
    for (const item of parsed) {
      const file = item.file;
      const recordingUrl = file.recording_url ?? null;
      const bodyHtml = prepareBriefingHtml(file.body_html, recordingUrl);
      const stored = async (filename: string | undefined) => {
        if (!filename) return null;
        const entry = findEntry(opened.entries, filename);
        if (!entry) return null;
        const key = `briefings/${file.id}/${filename}`;
        await storage.put(key, entry.data, contentTypeFor(filename));
        written.push(key);
        return key;
      };
      rows.push({
        id: file.id,
        weekOf: file.week_of,
        body: file.body,
        title: file.title,
        meetingDate: file.meeting_date,
        tags: file.tags,
        summaryBullets: file.summary_bullets,
        bodyHtml,
        bodyPlain: toPlainText(bodyHtml),
        sources: file.sources,
        recordingUrl,
        timestamps: file.timestamps,
        docxKey: await stored(file.docx_file),
        pdfKey: await stored(file.pdf_file),
        summaryAudioKey: await stored(file.summary_audio),
        fullAudioKey: await stored(file.full_audio),
        updatedAt: new Date(),
      });
    }

    await db.transaction(async (tx) => {
      await tx.insert(weeks).values({ weekOf, status: "draft" }).onConflictDoNothing();
      await tx.delete(briefings).where(eq(briefings.weekOf, weekOf));
      await tx.insert(briefings).values(rows);
      if (status === "published") {
        await tx.update(weeks).set({ status: "published" }).where(eq(weeks.weekOf, weekOf));
      }
    });
  } catch (error) {
    await Promise.all(written.map((key) => storage.delete(key).catch(() => undefined)));
    const message = error instanceof Error ? error.message : "The packet could not be stored.";
    return { ok: false, errors: [{ file: "packet.zip", message }] };
  }

  const nextKeys = new Set(rows.flatMap((row) => [row.docxKey, row.pdfKey, row.summaryAudioKey, row.fullAudioKey].filter(Boolean)));
  await Promise.all(
    previousKeys
      .filter((key) => !nextKeys.has(key))
      .map((key) => storage.delete(key).catch(() => undefined)),
  );

  return { ok: true, weekOf, briefingIds: rows.map((row) => row.id), status };
}

export async function loadBriefingRow(db: AppDb, id: string) {
  const rows = await db
    .select({ briefing: briefings, week: weeks })
    .from(briefings)
    .innerJoin(weeks, eq(briefings.weekOf, weeks.weekOf))
    .where(and(eq(briefings.id, id)));
  return rows[0] ?? null;
}
