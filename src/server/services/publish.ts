import { eq } from "drizzle-orm";
import type { AppDb } from "../db/client.js";
import { briefings, weeks } from "../db/schema.js";
import type { AppConfig } from "../config.js";
import type { StorageAdapter } from "./storage.js";
import { fullNarration, summaryNarration, type TtsProvider } from "./tts.js";

type AudioScope = "summary" | "full" | "both";

export async function generateBriefingAudio(
  db: AppDb,
  storage: StorageAdapter,
  tts: TtsProvider,
  config: AppConfig,
  briefingId: string,
  scope: AudioScope,
): Promise<{ warnings: string[] }> {
  const rows = await db.select().from(briefings).where(eq(briefings.id, briefingId));
  const row = rows[0];
  if (!row) return { warnings: ["Briefing not found."] };
  const warnings: string[] = [];
  const jobs: Array<"summary" | "full"> = scope === "both" ? ["summary", "full"] : [scope];
  for (const job of jobs) {
    const text = job === "summary"
      ? summaryNarration({ title: row.title, body: row.body, bullets: row.summaryBullets })
      : fullNarration({ title: row.title, plain: row.bodyPlain || row.title });
    try {
      const audio = await tts.synthesize({ text, voice: config.ttsVoice, model: config.ttsModel });
      const key = `briefings/${row.id}/${job}.mp3`;
      await storage.put(key, audio.audio, audio.contentType);
      await db
        .update(briefings)
        .set(job === "summary"
          ? { summaryAudioKey: key, updatedAt: new Date() }
          : { fullAudioKey: key, updatedAt: new Date() })
        .where(eq(briefings.id, row.id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Narration failed.";
      warnings.push(`${row.title} (${job}): ${message}`);
    }
  }
  return { warnings };
}

export async function publishWeek(
  db: AppDb,
  storage: StorageAdapter,
  tts: TtsProvider,
  config: AppConfig,
  weekOf: string,
): Promise<{ ok: true; warnings: string[] } | { ok: false; error: string }> {
  const existing = await db.select().from(weeks).where(eq(weeks.weekOf, weekOf));
  if (!existing[0]) return { ok: false, error: "That week is not on the desk." };
  const rows = await db.select().from(briefings).where(eq(briefings.weekOf, weekOf));
  const warnings: string[] = [];
  for (const row of rows) {
    const scope: AudioScope | null = !row.summaryAudioKey && !row.fullAudioKey
      ? "both"
      : !row.summaryAudioKey
        ? "summary"
        : !row.fullAudioKey
          ? "full"
          : null;
    if (!scope) continue;
    const result = await generateBriefingAudio(db, storage, tts, config, row.id, scope);
    warnings.push(...result.warnings);
  }
  await db.update(weeks).set({ status: "published", publishedAt: new Date() }).where(eq(weeks.weekOf, weekOf));
  return { ok: true, warnings };
}

export async function unpublishWeek(db: AppDb, weekOf: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await db.select().from(weeks).where(eq(weeks.weekOf, weekOf));
  if (!existing[0]) return { ok: false, error: "That week is not on the desk." };
  await db.update(weeks).set({ status: "draft" }).where(eq(weeks.weekOf, weekOf));
  return { ok: true };
}
