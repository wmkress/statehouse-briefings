import type { BriefingCard, BriefingDetail, ViewerRole } from "../../shared/briefing.js";
import type { AppConfig } from "../config.js";
import type { briefings, weeks } from "../db/schema.js";
import { mediaUrl, type MediaKind } from "./access.js";

export type Viewer = {
  role: ViewerRole;
  userId?: string;
  email?: string;
};

type BriefingRow = typeof briefings.$inferSelect;
type WeekRow = typeof weeks.$inferSelect;

export function isMember(viewer: Viewer): boolean {
  return viewer.role === "client" || viewer.role === "admin";
}

function maybeUrl(
  config: AppConfig,
  id: string,
  kind: MediaKind,
  key: string | null,
  allowed: boolean,
): string | null {
  if (!key || !allowed) return null;
  return mediaUrl(config, id, kind);
}

export function presentCard(config: AppConfig, row: BriefingRow, published: boolean, viewer: Viewer): BriefingCard {
  const member = isMember(viewer);
  const summaryAudioUrl = maybeUrl(config, row.id, "summary-audio", row.summaryAudioKey, published || viewer.role === "admin");
  const fullAudioUrl = maybeUrl(config, row.id, "full-audio", row.fullAudioKey, member && (published || viewer.role === "admin"));
  const listen = fullAudioUrl
    ? { url: fullAudioUrl, kind: "full" as const }
    : summaryAudioUrl
      ? { url: summaryAudioUrl, kind: "summary" as const }
      : null;
  return {
    id: row.id,
    weekOf: row.weekOf,
    body: row.body,
    title: row.title,
    meetingDate: row.meetingDate,
    tags: row.tags,
    summaryBullets: row.summaryBullets,
    recordingUrl: row.recordingUrl,
    published,
    hasSummaryAudio: Boolean(row.summaryAudioKey),
    hasFullAudio: Boolean(row.fullAudioKey),
    hasDocx: Boolean(row.docxKey),
    hasPdf: Boolean(row.pdfKey),
    listen,
  };
}

export function presentDetail(
  config: AppConfig,
  row: BriefingRow,
  week: WeekRow,
  viewer: Viewer,
): BriefingDetail {
  const published = week.status === "published";
  const member = isMember(viewer);
  const card = presentCard(config, row, published, viewer);
  const showFull = member && (published || viewer.role === "admin");
  return {
    ...card,
    bodyHtml: showFull ? row.bodyHtml : null,
    sources: row.sources,
    timestamps: row.timestamps,
    summaryAudioUrl: maybeUrl(config, row.id, "summary-audio", row.summaryAudioKey, published || viewer.role === "admin"),
    fullAudioUrl: maybeUrl(config, row.id, "full-audio", row.fullAudioKey, showFull),
    docxUrl: maybeUrl(config, row.id, "docx", row.docxKey, showFull),
    pdfUrl: maybeUrl(config, row.id, "pdf", row.pdfKey, showFull),
    access: viewer.role,
  };
}
