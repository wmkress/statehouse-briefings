import { eq } from "drizzle-orm";
import JSZip from "jszip";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { briefings, weeks } from "../src/server/db/schema.js";
import { importPacket } from "../src/server/services/packet.js";
import { createHarness, csrfFrom, type Harness } from "./harness.js";

const valid = {
  id: "2026-12-02-bpw",
  week_of: "2026-11-30",
  body: "Board of Public Works",
  title: "Sample — Board of Public Works meeting",
  meeting_date: "2026-12-02",
  tags: ["Energy", "Labor"],
  summary_bullets: [
    "Sample summary one for the packet test.",
    "Sample summary two for the packet test.",
    "Sample summary three for the packet test.",
  ],
  body_html: "<script>bad()</script><p>The mark [00:01:30] is a sample.</p>",
  sources: [{ label: "Sample agenda", url: "https://example.com/sample-agendas/bpw" }],
  recording_url: "https://www.youtube.com/watch?v=00000000000",
  timestamps: [{ label: "Sample item", seconds: 90 }],
  docx_file: "bpw.docx",
  pdf_file: "bpw.pdf",
};

async function zipOf(files: Record<string, string | Buffer>): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, contents] of Object.entries(files)) zip.file(name, contents);
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("packet import", () => {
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

  it("stores a valid packet as a draft and sanitizes the note", async () => {
    const buffer = await zipOf({
      "bpw.json": JSON.stringify(valid),
      "bpw.docx": Buffer.from("docx"),
      "bpw.pdf": Buffer.from("pdf"),
    });
    const result = await importPacket(harness.db, harness.storage, buffer);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe("draft");
    const stored = await harness.storage.get("briefings/2026-12-02-bpw/bpw.pdf");
    expect(stored?.body.toString()).toBe("pdf");
    const rows = await harness.db.select().from(briefings);
    expect(rows[0]?.bodyHtml).not.toContain("script");
    expect(rows[0]?.bodyHtml).toContain("t=90");
    expect(rows[0]?.bodyPlain.toLowerCase()).toContain("sample");
  });

  it("reports a missing attachment and does not publish a partial week", async () => {
    const buffer = await zipOf({ "bpw.json": JSON.stringify(valid) });
    const result = await importPacket(harness.db, harness.storage, buffer);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((error) => error.message.includes("bpw.docx"))).toBe(true);
    const staged = await harness.db.select().from(weeks);
    expect(staged).toHaveLength(0);
  });

  it("rejects a packet whose JSON does not match the schema", async () => {
    const buffer = await zipOf({
      "bad.json": JSON.stringify({ ...valid, tags: ["Not a practice area"], summary_bullets: ["only one"] }),
    });
    const result = await importPacket(harness.db, harness.storage, buffer);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]?.file).toBe("bad.json");
    expect(result.errors[0]?.message).toMatch(/tags|summary_bullets/);
  });

  it("refuses a public upload and keeps an editor's staged week off the public feed", async () => {
    const visitor = harness.agent();
    const primed = await visitor.get("/api/auth/me");
    const csrf = csrfFrom(primed);
    const payload = { ...valid, docx_file: undefined, pdf_file: undefined };
    const buffer = await zipOf({ "bpw.json": JSON.stringify(payload) });
    const denied = await visitor.post("/api/admin/packets").set("x-csrf-token", csrf).attach("packet", buffer, "week.zip");
    expect(denied.status).toBe(401);

    const editor = harness.agent();
    const editorPrimed = await editor.get("/api/auth/me");
    await editor.post("/api/auth/request").set("x-csrf-token", csrfFrom(editorPrimed)).send({ email: "admin@example.com" });
    const token = harness.emails.at(-1)?.text.match(/token=([^&\s]+)/)?.[1];
    expect(token).toBeTruthy();
    const signedIn = await editor.get(`/api/auth/verify?token=${encodeURIComponent(token ?? "")}`);
    expect(signedIn.status).toBe(303);
    const uploaded = await editor.post("/api/admin/packets").set("x-csrf-token", csrfFrom(editorPrimed)).attach("packet", buffer, "week.zip");
    expect(uploaded.status).toBe(200);
    const feed = await visitor.get("/api/briefings");
    expect(feed.body.briefings).toEqual([]);
    const staged = await harness.db.select().from(weeks).where(eq(weeks.weekOf, "2026-11-30"));
    expect(staged[0]?.status).toBe("draft");
  });
});
