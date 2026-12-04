import "dotenv/config";
import { getConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { runMigrations } from "./db/migrate.js";
import { ResendEmailSender } from "./services/email.js";
import { createStorage } from "./services/storage.js";
import { createTtsProvider } from "./services/tts.js";
import { seedIfEmpty } from "./seed.js";

const config = getConfig();
const { db, pool } = createDb(config.databaseUrl);
await runMigrations(db);
const result = await seedIfEmpty({
  db,
  config,
  storage: await createStorage(config.storageDriver, config.storageDir),
  email: new ResendEmailSender(config),
  tts: createTtsProvider(config),
});
await pool.end();
console.log(result.seeded ? "Sample briefings loaded." : "Database already has briefings; nothing added.");
