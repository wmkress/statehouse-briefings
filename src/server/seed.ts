import { readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { AppDeps } from "./deps.js";
import { allowlist, briefings, weeks } from "./db/schema.js";
import { prepareBriefingHtml, toPlainText } from "./services/html.js";
import { importPacket } from "./services/packet.js";

const DRAFT_HTML = `
<h2>Sample briefing</h2>
<p>This note is placeholder text for the unpublished desk. It is not a record of a meeting, and it does not describe testimony, a vote, or a person.</p>
<p>A sample citation [00:04:10] shows where a recording mark would sit once a source is attached.</p>
<ul>
  <li>Sample point held back until the week is published.</li>
  <li>Another sample point, with no attribution.</li>
</ul>
`;

export async function seedIfEmpty(deps: AppDeps): Promise<{ seeded: boolean }> {
  const existing = await deps.db.select({ id: briefings.id }).from(briefings).limit(1);
  if (existing.length > 0) return { seeded: false };

  const zipPath = path.resolve("examples/sample-packet.zip");
  const buffer = readFileSync(zipPath);
  const imported = await importPacket(deps.db, deps.storage, buffer);
  if (!imported.ok) {
    throw new Error(`Sample packet failed: ${imported.errors.map((error) => `${error.file}: ${error.message}`).join(" | ")}`);
  }
  await deps.db
    .update(weeks)
    .set({ status: "published", publishedAt: new Date("2026-12-03T15:00:00Z") })
    .where(eq(weeks.weekOf, imported.weekOf));

  const draftWeek = "2026-12-07";
  await deps.db.insert(weeks).values({ weekOf: draftWeek, status: "draft" }).onConflictDoNothing();
  const recordingUrl = "https://example.com/sample-recordings/insurance-administration";
  const bodyHtml = prepareBriefingHtml(DRAFT_HTML, recordingUrl);
  await deps.db.insert(briefings).values({
    id: "2026-12-08-sample-draft",
    weekOf: draftWeek,
    body: "Maryland Insurance Administration",
    title: "Sample — Draft insurance administration meeting",
    meetingDate: "2026-12-08",
    tags: ["Health Care"],
    summaryBullets: [
      "Sample summary: this draft is hidden from the public library until the week is published.",
      "Sample summary: the note uses placeholder language only.",
      "Sample summary: no recording, document, or narration is attached yet.",
    ],
    bodyHtml,
    bodyPlain: toPlainText(bodyHtml),
    sources: [{ label: "Sample agenda", url: "https://example.com/sample-agendas/insurance" }],
    recordingUrl,
    timestamps: [{ label: "Sample item", seconds: 250 }],
  });

  await deps.db.insert(allowlist).values({
    id: "sample-client",
    email: "client@example.com",
    name: "Sample Client",
    organization: "Sample Organization",
    notes: "Seeded example. Remove before inviting real clients.",
  }).onConflictDoNothing();

  return { seeded: true };
}
