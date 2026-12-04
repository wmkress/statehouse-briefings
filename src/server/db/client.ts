import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as relations from "./schema.js";

const { Pool } = pg;

export function createDb(databaseUrl: string) {
  const pool = new Pool({ connectionString: databaseUrl, max: 10 });
  const db = drizzle(pool, { schema: relations.schema });
  return { db, pool };
}

export type AppDb = ReturnType<typeof createDb>["db"];
