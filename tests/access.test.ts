import { eq } from "drizzle-orm";
import JSZip from "jszip";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { weeks } from "../src/server/db/schema.js";
import { importPacket } from "../src/server/services/packet.js";
import { allow, createHarness, csrfFrom, type Harness } from "./harness.js";

const briefing = {
  id: "2026-12-02-bpw",
  week_of: "2026-11-30",
  body: "Board of Public Works",
  title: "Sample — Board of Public Works meeting",
  meeting_date: "2026-12-02",
  tags: ["Energy"],
  summary_bullets: ["Sample summary one.", "Sample summary two.", "Sample summary three."],
  body_html: "<p>Full sample note for clients only.</p>",
  recording_url: "https://example.com/sample-recordings/bpw",
  timestamps: [],
  sources: [],
  pdf_file: "bpw.pdf",
  summary_audio: "bpw_summary.mp3",
  full_audio: "bpw_full.mp3",
};

async function packet(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("bpw.json", JSON.stringify(briefing));
  zip.file("bpw.pdf", Buffer.from("%PDF-1.4 sample"));
  zip.file("bpw_summary.mp3", Buffer.from("summary-bytes"));
  zip.file("bpw_full.mp3", Buffer.from("full-bytes"));
  return zip.generateAsync({ type: "nodebuffer" });
}

async function signIn(harness: Harness, email: string) {
  const agent = harness.agent();
  const primed = await agent.get("/api/csrf");
  await agent.post("/api/auth/request").set("x-csrf-token", csrfFrom(primed)).send({ email });
  const token = harness.emails.at(-1)?.text.match(/token=([^&\s]+)/)?.[1] ?? "";
  await agent.get(`/api/auth/verify?token=${encodeURIComponent(token)}`);
  return agent;
}

describe("access control", () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  it("hides the full note and files from the public and serves them to a client", async () => {
    const imported = await importPacket(harness.db, harness.storage, await packet());
    expect(imported.ok).toBe(true);
    await harness.db.update(weeks).set({ status: "published", publishedAt: new Date() }).where(eq(weeks.weekOf, "2026-11-30"));
    await allow(harness.db, "client@example.com");

    const visitor = harness.agent();
    const card = await visitor.get("/api/briefings");
    expect(card.body.briefings).toHaveLength(1);
    expect(card.body.briefings[0].summaryBullets).toHaveLength(3);
    expect(card.body.briefings[0].listen.kind).toBe("summary");

    const pub = await visitor.get("/api/briefings/2026-12-02-bpw");
    expect(pub.status).toBe(200);
    expect(pub.body.briefing.bodyHtml).toBeNull();
    expect(pub.body.briefing.pdfUrl).toBeNull();
    expect(pub.body.briefing.fullAudioUrl).toBeNull();
    expect(pub.body.briefing.summaryAudioUrl).toContain("/api/media/");

    const summary = await visitor.get(pub.body.briefing.summaryAudioUrl);
    expect(summary.status).toBe(200);
    expect(summary.headers["content-type"]).toMatch(/audio/);
    const fullDenied = await visitor.get("/api/media/2026-12-02-bpw/full-audio");
    expect(fullDenied.status).toBe(401);
    const pdfDenied = await visitor.get("/api/media/2026-12-02-bpw/pdf");
    expect(pdfDenied.status).toBe(401);

    const client = await signIn(harness, "client@example.com");
    const detail = await client.get("/api/briefings/2026-12-02-bpw");
    expect(detail.body.briefing.bodyHtml).toContain("clients only");
    expect(detail.body.briefing.listen.kind).toBe("full");
    const pdf = await client.get("/api/media/2026-12-02-bpw/pdf");
    expect(pdf.status).toBe(200);
    expect(Buffer.from(pdf.body).toString()).toContain("%PDF");

    const outsider = harness.agent();
    const signedPdf = await outsider.get(detail.body.briefing.pdfUrl);
    expect(signedPdf.status).toBe(200);
  });

  it("keeps a draft invisible to the public and visible to an editor", async () => {
    const imported = await importPacket(harness.db, harness.storage, await packet());
    expect(imported.ok).toBe(true);
    const visitor = harness.agent();
    const hidden = await visitor.get("/api/briefings/2026-12-02-bpw");
    expect(hidden.status).toBe(404);
    const feed = await visitor.get("/api/briefings");
    expect(feed.body.briefings).toEqual([]);
    const audio = await visitor.get("/api/media/2026-12-02-bpw/summary-audio");
    expect(audio.status).toBe(404);

    const editor = await signIn(harness, "admin@example.com");
    const preview = await editor.get("/api/briefings/2026-12-02-bpw");
    expect(preview.status).toBe(200);
    expect(preview.body.briefing.published).toBe(false);
    expect(preview.body.briefing.bodyHtml).toContain("clients only");
    const sitemap = await visitor.get("/sitemap.xml");
    expect(sitemap.text).not.toContain("2026-12-02-bpw");
  });
});
