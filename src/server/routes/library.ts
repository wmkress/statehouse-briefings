import { desc, eq } from "drizzle-orm";
import type { Express, Response } from "express";
import { z } from "zod";
import { isPracticeArea, PRACTICE_AREAS } from "../../shared/practice-areas.js";
import type { AppDeps } from "../deps.js";
import { briefings, inquiries, weeks } from "../db/schema.js";
import { asyncHandler, rateLimit, viewerOf } from "../http.js";
import { isMediaKind, verifyMediaAccess } from "../services/access.js";
import { sha256 } from "../services/crypto.js";
import { loadBriefingRow } from "../services/packet.js";
import { isMember, presentCard, presentDetail } from "../services/present.js";

const inquirySchema = z.object({
  name: z.string().trim().min(1).max(160),
  organization: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200),
  practiceAreas: z.array(z.enum(PRACTICE_AREAS)).max(5).default([]),
  message: z.string().trim().min(1).max(5000),
  company_website: z.string().optional().default(""),
});

function tagsFromQuery(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return list.filter((item): item is string => typeof item === "string" && isPracticeArea(item));
}

function sendBytes(res: Response, body: Buffer, contentType: string, filename: string, inline: boolean): void {
  const range = res.req.headers.range;
  const disposition = `${inline ? "inline" : "attachment"}; filename="${filename}"`;
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Disposition", disposition);
  res.setHeader("Cache-Control", inline ? "private, max-age=3600" : "private, no-store");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.status(416).end();
      return;
    }
    const size = body.length;
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= size) {
      res.status(416).setHeader("Content-Range", `bytes */${size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
    res.setHeader("Content-Length", String(end - start + 1));
    res.type(contentType).end(body.subarray(start, end + 1));
    return;
  }
  res.setHeader("Content-Length", String(body.length));
  res.type(contentType).end(body);
}

export function registerLibraryRoutes(app: Express, deps: AppDeps): void {
  app.get(
    "/api/briefings",
    asyncHandler(async (req, res) => {
      const published = await deps.db
        .select()
        .from(weeks)
        .where(eq(weeks.status, "published"))
        .orderBy(desc(weeks.weekOf));
      const weekList = published.map((week) => week.weekOf);
      const requested = typeof req.query.week === "string" ? req.query.week : "";
      const weekOf = weekList.includes(requested) ? requested : (weekList[0] ?? null);
      if (!weekOf) {
        res.json({ weekOf: null, weeks: [], briefings: [] });
        return;
      }
      const tags = tagsFromQuery(req.query.tag);
      let rows = await deps.db
        .select()
        .from(briefings)
        .where(eq(briefings.weekOf, weekOf))
        .orderBy(desc(briefings.meetingDate), desc(briefings.id));
      if (tags.length > 0) {
        rows = rows.filter((row) => row.tags.some((tag) => tags.includes(tag)));
      }
      const viewer = viewerOf(req);
      res.set("Cache-Control", "private, no-store");
      res.json({
        weekOf,
        weeks: weekList,
        briefings: rows.map((row) => presentCard(deps.config, row, true, viewer)),
      });
    }),
  );

  app.get(
    "/api/briefings/:id",
    asyncHandler(async (req, res) => {
      const row = await loadBriefingRow(deps.db, req.params.id);
      if (!row || (row.week.status !== "published" && viewerOf(req).role !== "admin")) {
        res.status(404).json({ error: "This briefing is not available." });
        return;
      }
      res.set("Cache-Control", "private, no-store");
      res.json({ briefing: presentDetail(deps.config, row.briefing, row.week, viewerOf(req)) });
    }),
  );

  app.get(
    "/api/media/:id/:kind",
    asyncHandler(async (req, res) => {
      const kind = req.params.kind;
      if (!isMediaKind(kind)) {
        res.status(404).end();
        return;
      }
      const row = await loadBriefingRow(deps.db, req.params.id);
      if (!row) {
        res.status(404).end();
        return;
      }
      const viewer = viewerOf(req);
      const signed = verifyMediaAccess(
        deps.config,
        kind,
        row.briefing.id,
        typeof req.query.access === "string" ? req.query.access : undefined,
      );
      const published = row.week.status === "published";
      if (!published && viewer.role !== "admin" && !signed) {
        res.status(404).end();
        return;
      }
      const member = isMember(viewer);
      const allowed = kind === "summary-audio"
        ? published || viewer.role === "admin" || signed
        : viewer.role === "admin" || signed || (published && member);
      if (!allowed) {
        res.status(viewer.role === "public" ? 401 : 403).json({ error: "That file is for clients of the firm." });
        return;
      }
      const key = kind === "summary-audio"
        ? row.briefing.summaryAudioKey
        : kind === "full-audio"
          ? row.briefing.fullAudioKey
          : kind === "docx"
            ? row.briefing.docxKey
            : row.briefing.pdfKey;
      if (!key) {
        res.status(404).json({ error: "That file has not been added." });
        return;
      }
      const stored = await deps.storage.get(key);
      if (!stored) {
        res.status(404).json({ error: "That file has not been added." });
        return;
      }
      const filename = key.split("/").pop() ?? "download";
      sendBytes(res, stored.body, stored.contentType, filename, kind.endsWith("audio"));
    }),
  );

  app.post(
    "/api/inquiries",
    rateLimit(deps.config, { name: "inquiry", windowMs: 60 * 60 * 1000, max: 5 }),
    asyncHandler(async (req, res) => {
      const parsed = inquirySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Check the form and try again. Name, organization, email, and a short note are required." });
        return;
      }
      if (parsed.data.company_website.trim()) {
        res.json({ ok: true });
        return;
      }
      const id = crypto.randomUUID();
      await deps.db.insert(inquiries).values({
        id,
        name: parsed.data.name,
        organization: parsed.data.organization,
        email: parsed.data.email.toLowerCase(),
        practiceAreas: parsed.data.practiceAreas,
        message: parsed.data.message,
        ipHash: req.ip ? sha256(`${deps.config.sessionSecret}:${req.ip}`).slice(0, 24) : null,
      });
      const text = [
        "A new access inquiry arrived.",
        "",
        `Name: ${parsed.data.name}`,
        `Organization: ${parsed.data.organization}`,
        `Email: ${parsed.data.email}`,
        `Practice areas: ${parsed.data.practiceAreas.join(", ") || "Not specified"}`,
        "",
        parsed.data.message,
      ].join("\n");
      for (const admin of deps.config.adminEmails) {
        try {
          await deps.email.send({
            to: admin,
            subject: `Access inquiry from ${parsed.data.name}`,
            text,
          });
        } catch (error) {
          console.error("Inquiry mail failed", error);
        }
      }
      res.json({ ok: true });
    }),
  );
}
