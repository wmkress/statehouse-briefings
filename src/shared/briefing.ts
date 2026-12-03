import { z } from "zod";
import { PRACTICE_AREAS } from "./practice-areas.js";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Must be a date in YYYY-MM-DD form")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Must be a real calendar date");

const httpUrl = z
  .string()
  .trim()
  .url("Must be a URL")
  .refine((value) => /^https?:\/\//i.test(value), "Must be an http or https URL");

const filename = z
  .string()
  .trim()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/,
    "File names must be a single plain name, with no folders",
  );

export const briefingFileSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and hyphens")
    .max(80),
  week_of: isoDate,
  body: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(240),
  meeting_date: isoDate,
  tags: z
    .array(z.enum(PRACTICE_AREAS))
    .min(1, "Choose at least one practice area")
    .max(5)
    .transform((tags) => [...new Set(tags)]),
  summary_bullets: z.array(z.string().trim().min(1).max(500)).min(3).max(5),
  body_html: z.string().trim().min(1).max(200_000),
  sources: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(160),
        url: httpUrl,
      }),
    )
    .max(20)
    .default([]),
  recording_url: httpUrl.nullable().optional(),
  timestamps: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(200),
        seconds: z.number().int().nonnegative().max(60 * 60 * 24),
      }),
    )
    .max(80)
    .default([]),
  docx_file: filename.regex(/\.docx$/i, "Word files must use .docx").optional(),
  pdf_file: filename.regex(/\.pdf$/i, "PDF files must use .pdf").optional(),
  summary_audio: filename.regex(/\.mp3$/i, "Audio files must use .mp3").optional(),
  full_audio: filename.regex(/\.mp3$/i, "Audio files must use .mp3").optional(),
});

export type BriefingFile = z.infer<typeof briefingFileSchema>;

export type SourceLink = { label: string; url: string };
export type TimestampMark = { label: string; seconds: number };

export type ListenTarget = {
  url: string;
  kind: "summary" | "full";
};

export type BriefingCard = {
  id: string;
  weekOf: string;
  body: string;
  title: string;
  meetingDate: string;
  tags: string[];
  summaryBullets: string[];
  recordingUrl: string | null;
  published: boolean;
  hasSummaryAudio: boolean;
  hasFullAudio: boolean;
  hasDocx: boolean;
  hasPdf: boolean;
  listen: ListenTarget | null;
};

export type BriefingDetail = BriefingCard & {
  bodyHtml: string | null;
  sources: SourceLink[];
  timestamps: TimestampMark[];
  summaryAudioUrl: string | null;
  fullAudioUrl: string | null;
  docxUrl: string | null;
  pdfUrl: string | null;
  access: "public" | "client" | "admin";
};

export type ViewerRole = "public" | "client" | "admin";

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.join(".");
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join("; ");
}
