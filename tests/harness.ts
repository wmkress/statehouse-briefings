import { eq } from "drizzle-orm";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { getConfig } from "../src/server/config.js";
import { createDb, type AppDb } from "../src/server/db/client.js";
import { runMigrations } from "../src/server/db/migrate.js";
import { allowlist, truncateForTests, users } from "../src/server/db/schema.js";
import type { AppDeps } from "../src/server/deps.js";
import type { EmailMessage } from "../src/server/services/email.js";
import { MemoryStorage } from "../src/server/services/storage.js";
import type { TtsProvider } from "../src/server/services/tts.js";

export type Harness = {
  app: ReturnType<typeof createApp>;
  db: AppDb;
  deps: AppDeps;
  emails: EmailMessage[];
  storage: MemoryStorage;
  reset: () => Promise<void>;
  close: () => Promise<void>;
  agent: () => ReturnType<typeof request.agent>;
};

export function csrfFrom(response: request.Response): string {
  const header = response.headers["set-cookie"];
  const list = Array.isArray(header) ? header : header ? [header] : [];
  const line = list.find((item) => item.startsWith("sb_csrf="));
  if (!line) throw new Error("CSRF cookie was not set.");
  return decodeURIComponent(line.split(";")[0].slice("sb_csrf=".length));
}

export async function createHarness(): Promise<Harness> {
  const config = getConfig();
  const { db, pool } = createDb(config.databaseUrl);
  await runMigrations(db);
  const storage = new MemoryStorage();
  const emails: EmailMessage[] = [];
  const tts: TtsProvider = {
    id: "test",
    async synthesize(input) {
      return { audio: Buffer.from(`audio:${input.voice}:${input.text.slice(0, 40)}`), contentType: "audio/mpeg" };
    },
  };
  const deps: AppDeps = {
    db,
    config,
    storage,
    email: { async send(message) { emails.push(message); } },
    tts,
  };
  const app = createApp(deps);
  return {
    app,
    db,
    deps,
    emails,
    storage,
    agent: () => request.agent(app),
    reset: async () => {
      emails.length = 0;
      await db.execute(truncateForTests);
    },
    close: async () => {
      await pool.end();
    },
  };
}

export async function allow(db: AppDb, email: string): Promise<void> {
  await db.insert(allowlist).values({
    id: crypto.randomUUID(),
    email,
    name: "Test Client",
    organization: "Test Organization",
  });
}

export async function userCount(db: AppDb, email: string): Promise<number> {
  const rows = await db.select().from(users).where(eq(users.email, email));
  return rows.length;
}
