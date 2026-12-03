import { desc, eq } from "drizzle-orm";
import type { Express } from "express";
import multer from "multer";
import { z } from "zod";
import { PRACTICE_AREAS } from "../../shared/practice-areas.js";
import type { AppDeps } from "../deps.js";
import { allowlist, briefings, inquiries, weeks } from "../db/schema.js";
import { asyncHandler, requireAdmin } from "../http.js";
import { importPacket } from "../services/packet.js";
import { generateBriefingAudio, publishWeek, unpublishWeek } from "../services/publish.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024, files: 1 },
});

const allowSchema = z.object({
  email: z.string().trim().email().max(200),
  name: z.string().trim().max(160).optional().default(""),
  organization: z.string().trim().max(200).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
});

const audioSchema = z.object({
  scope: z.enum(["summary", "full", "both"]).default("both"),
});

const inquiryPatch = z.object({
  status: z.enum(["new", "reviewed", "closed"]),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function registerAdminRoutes(app: Express, deps: AppDeps): void {
  app.get(
    "/api/admin/weeks",
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const weekRows = await deps.db.select().from(weeks).orderBy(desc(weeks.weekOf));
      const briefingRows = await deps.db.select().from(briefings).orderBy(desc(briefings.meetingDate));
      res.json({
        weeks: weekRows.map((week) => ({
          weekOf: week.weekOf,
          status: week.status,
          publishedAt: week.publishedAt,
          briefings: briefingRows
            .filter((row) => row.weekOf === week.weekOf)
            .map((row) => ({
              id: row.id,
              title: row.title,
              body: row.body,
              meetingDate: row.meetingDate,
              tags: row.tags,
              hasSummaryAudio: Boolean(row.summaryAudioKey),
              hasFullAudio: Boolean(row.fullAudioKey),
              hasDocx: Boolean(row.docxKey),
              hasPdf: Boolean(row.pdfKey),
            })),
        })),
      });
    }),
  );

  app.post(
    "/api/admin/packets",
    requireAdmin,
    upload.single("packet"),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: "Choose a .zip packet." });
        return;
      }
      const result = await importPacket(deps.db, deps.storage, req.file.buffer);
      if (!result.ok) {
        res.status(422).json({ error: "The packet needs corrections.", errors: result.errors });
        return;
      }
      res.json(result);
    }),
  );

  app.post(
    "/api/admin/weeks/:weekOf/publish",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const weekOf = isoDate.safeParse(req.params.weekOf);
      if (!weekOf.success) {
        res.status(400).json({ error: "That week is not a date." });
        return;
      }
      const result = await publishWeek(deps.db, deps.storage, deps.tts, deps.config, weekOf.data);
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json(result);
    }),
  );

  app.post(
    "/api/admin/weeks/:weekOf/unpublish",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const weekOf = isoDate.safeParse(req.params.weekOf);
      if (!weekOf.success) {
        res.status(400).json({ error: "That week is not a date." });
        return;
      }
      const result = await unpublishWeek(deps.db, weekOf.data);
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json(result);
    }),
  );

  app.post(
    "/api/admin/briefings/:id/audio",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const parsed = audioSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: "Choose summary, full, or both." });
        return;
      }
      const result = await generateBriefingAudio(
        deps.db,
        deps.storage,
        deps.tts,
        deps.config,
        req.params.id,
        parsed.data.scope,
      );
      if (result.warnings.some((warning) => warning === "Briefing not found.")) {
        res.status(404).json({ error: "This briefing is not available." });
        return;
      }
      res.json({ ok: result.warnings.length === 0, warnings: result.warnings });
    }),
  );

  app.get(
    "/api/admin/allowlist",
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const rows = await deps.db.select().from(allowlist).orderBy(allowlist.email);
      res.json({
        entries: rows.map((row) => ({
          id: row.id,
          email: row.email,
          name: row.name,
          organization: row.organization,
          notes: row.notes,
          createdAt: row.createdAt,
        })),
      });
    }),
  );

  app.post(
    "/api/admin/allowlist",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const parsed = allowSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Enter a valid email address." });
        return;
      }
      const email = parsed.data.email.toLowerCase();
      const existing = await deps.db.select().from(allowlist).where(eq(allowlist.email, email));
      if (existing[0]) {
        await deps.db
          .update(allowlist)
          .set({
            name: parsed.data.name || existing[0].name,
            organization: parsed.data.organization || existing[0].organization,
            notes: parsed.data.notes || existing[0].notes,
          })
          .where(eq(allowlist.id, existing[0].id));
        res.json({ ok: true, id: existing[0].id });
        return;
      }
      const id = crypto.randomUUID();
      await deps.db.insert(allowlist).values({
        id,
        email,
        name: parsed.data.name || null,
        organization: parsed.data.organization || null,
        notes: parsed.data.notes || null,
        createdBy: req.viewer.email ?? null,
      });
      res.status(201).json({ ok: true, id });
    }),
  );

  app.delete(
    "/api/admin/allowlist/:id",
    requireAdmin,
    asyncHandler(async (req, res) => {
      await deps.db.delete(allowlist).where(eq(allowlist.id, req.params.id));
      res.json({ ok: true });
    }),
  );

  app.get(
    "/api/admin/inquiries",
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const rows = await deps.db.select().from(inquiries).orderBy(desc(inquiries.createdAt));
      res.json({
        inquiries: rows.map((row) => ({
          id: row.id,
          name: row.name,
          organization: row.organization,
          email: row.email,
          practiceAreas: row.practiceAreas,
          message: row.message,
          status: row.status,
          createdAt: row.createdAt,
        })),
      });
    }),
  );

  app.patch(
    "/api/admin/inquiries/:id",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const parsed = inquiryPatch.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Choose a status." });
        return;
      }
      const updated = await deps.db
        .update(inquiries)
        .set({ status: parsed.data.status })
        .where(eq(inquiries.id, req.params.id))
        .returning({ id: inquiries.id });
      if (!updated[0]) {
        res.status(404).json({ error: "That inquiry is not on file." });
        return;
      }
      res.json({ ok: true });
    }),
  );
}

export const practiceAreas = PRACTICE_AREAS;
