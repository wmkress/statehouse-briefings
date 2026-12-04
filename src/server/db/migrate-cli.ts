import "dotenv/config";
import { createDb } from "./client.js";
import { runMigrations } from "./migrate.js";
import { getConfig } from "../config.js";

const config = getConfig();
const { db, pool } = createDb(config.databaseUrl);
await runMigrations(db);
await pool.end();
console.log("Migrations applied.");
