import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { magicLinks } from "../src/server/db/schema.js";
import { allow, createHarness, csrfFrom, type Harness } from "./harness.js";

function tokenFrom(text: string | undefined): string {
  return text?.match(/token=([^&\s]+)/)?.[1] ?? "";
}

describe("magic links", () => {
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

  it("signs in an allow-listed client once, and sends everyone else to request access", async () => {
    const agent = harness.agent();
    const open = await agent.post("/api/auth/request").send({ email: "client@example.com" });
    expect(open.status).toBe(403);
    const csrf = csrfFrom(open);
    const unknown = await agent.post("/api/auth/request").set("x-csrf-token", csrf).send({ email: "stranger@example.com" });
    expect(unknown.body.result).toBe("request_access");
    expect(harness.emails).toHaveLength(0);

    await allow(harness.db, "client@example.com");
    const sent = await agent.post("/api/auth/request").set("x-csrf-token", csrf).send({ email: "Client@Example.com", next: "/admin" });
    expect(sent.body.result).toBe("sent");
    const token = tokenFrom(harness.emails[0]?.text);
    expect(token).not.toBe("");

    const verified = await agent.get(`/api/auth/verify?token=${encodeURIComponent(token)}`);
    expect(verified.status).toBe(303);
    expect(verified.headers.location).toBe("/admin");
    const me = await agent.get("/api/auth/me");
    expect(me.body.user).toEqual({ email: "client@example.com", role: "client" });

    const again = await agent.get(`/api/auth/verify?token=${encodeURIComponent(token)}`);
    expect(again.status).toBe(303);
    expect(again.headers.location).toBe("/login?error=used");
  });

  it("refuses an expired link and signs an editor in from ADMIN_EMAILS", async () => {
    await allow(harness.db, "client@example.com");
    const agent = harness.agent();
    const primed = await agent.get("/api/csrf");
    const csrf = csrfFrom(primed);
    await agent.post("/api/auth/request").set("x-csrf-token", csrf).send({ email: "client@example.com" });
    const token = tokenFrom(harness.emails.at(-1)?.text);
    const rows = await harness.db.select().from(magicLinks);
    await harness.db.update(magicLinks).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(magicLinks.id, rows[0].id));
    const expired = await agent.get(`/api/auth/verify?token=${encodeURIComponent(token)}`);
    expect(expired.headers.location).toBe("/login?error=expired");

    const editor = harness.agent();
    const editorPrimed = await editor.get("/api/csrf");
    const response = await editor
      .post("/api/auth/request")
      .set("x-csrf-token", csrfFrom(editorPrimed))
      .send({ email: "admin@example.com" });
    expect(response.body.result).toBe("sent");
    const editorToken = tokenFrom(harness.emails.at(-1)?.text);
    const signed = await editor.get(`/api/auth/verify?token=${encodeURIComponent(editorToken)}`);
    expect(signed.headers.location).toBe("/");
    const me = await editor.get("/api/auth/me");
    expect(me.body.user.role).toBe("admin");
  });

  it("rejects a nonsense token", async () => {
    const agent = harness.agent();
    const response = await agent.get("/api/auth/verify?token=not-a-real-link");
    expect(response.headers.location).toBe("/login?error=invalid");
  });
});
