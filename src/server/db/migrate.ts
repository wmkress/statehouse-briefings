import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { AppDb } from "./client.js";

export async function runMigrations(db: AppDb): Promise<void> {
  await migrate(db, { migrationsFolder: path.resolve("drizzle") });
}
