import type { AppConfig } from "../config.js";
import { signPayload, signaturesMatch } from "./crypto.js";

export type MediaKind = "summary-audio" | "full-audio" | "docx" | "pdf";

const KINDS = new Set<MediaKind>(["summary-audio", "full-audio", "docx", "pdf"]);

export function isMediaKind(value: string): value is MediaKind {
  return KINDS.has(value as MediaKind);
}

export function signMediaAccess(config: AppConfig, kind: MediaKind, id: string, ttlSeconds = 60 * 60 * 2): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${kind}:${id}:${exp}`;
  const sig = signPayload(config.sessionSecret, payload);
  return `${exp}.${sig}`;
}

export function verifyMediaAccess(config: AppConfig, kind: MediaKind, id: string, token: string | undefined): boolean {
  if (!token) return false;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return false;
  const exp = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!/^\d+$/.test(exp)) return false;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return false;
  const expected = signPayload(config.sessionSecret, `${kind}:${id}:${exp}`);
  return signaturesMatch(sig, expected);
}

export function mediaUrl(config: AppConfig, id: string, kind: MediaKind): string {
  const access = signMediaAccess(config, kind, id);
  return `/api/media/${id}/${kind}?access=${encodeURIComponent(access)}`;
}
