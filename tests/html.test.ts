import { describe, expect, it } from "vitest";
import { briefingFileSchema } from "../src/shared/briefing.js";
import { linkTimestamps, prepareBriefingHtml, recordingHref } from "../src/server/services/html.js";
import { narrationChunks } from "../src/server/services/tts.js";

describe("briefing HTML", () => {
  it("strips scripts and links a timestamp to a YouTube offset", () => {
    const html = prepareBriefingHtml(
      `<script>alert(1)</script><p onclick="x">Hear the item [00:12:05] now.</p>`,
      "https://www.youtube.com/watch?v=00000000000",
    );
    expect(html).not.toContain("script");
    expect(html).not.toContain("onclick");
    expect(html).toContain("t=725");
    expect(html).toContain("[00:12:05]");
  });

  it("turns a youtu.be link into a watch URL at the mark", () => {
    expect(recordingHref("https://youtu.be/00000000000", 90)).toBe("https://www.youtube.com/watch?v=00000000000&t=90");
  });

  it("uses a fragment for a non-YouTube recording", () => {
    const html = linkTimestamps("<p>Mark [01:02:03] here.</p>", "https://example.com/sample-recordings/hscrc");
    expect(html).toContain("https://example.com/sample-recordings/hscrc#t=3723");
  });

  it("rejects a filename that leaves the packet", () => {
    const result = briefingFileSchema.safeParse({
      id: "2026-12-02-bpw",
      week_of: "2026-11-30",
      body: "Board of Public Works",
      title: "Sample",
      meeting_date: "2026-12-02",
      tags: ["Energy"],
      summary_bullets: ["One sample.", "Two sample.", "Three sample."],
      body_html: "<p>Sample</p>",
      docx_file: "../secret.docx",
    });
    expect(result.success).toBe(false);
  });

  it("keeps narration inside the provider's chunk limit", () => {
    const { chunks, truncated } = narrationChunks(`${"word ".repeat(20000)}`);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length < 4000)).toBe(true);
    expect(truncated).toBe(true);
  });
});
