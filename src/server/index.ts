import "dotenv/config";
import { getConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { runMigrations } from "./db/migrate.js";
import { createApp } from "./app.js";
import { attachFrontend } from "./frontend.js";
import { ResendEmailSender } from "./services/email.js";
import { createStorage } from "./services/storage.js";
import { createTtsProvider } from "./services/tts.js";
import { seedIfEmpty } from "./seed.js";

const config = getConfig();
const { db, pool } = createDb(config.databaseUrl);
const deps = {
  db,
  config,
  storage: createStorage(config.storageDriver, config.storageDir),
  email: new ResendEmailSender(config),
  tts: createTtsProvider(config),
};

await runMigrations(db);
if (config.seedSample) {
  const seeded = await seedIfEmpty(deps);
  if (seeded.seeded) console.log("[statehouse] Loaded the sample week.");
}

const app = createApp(deps);
await attachFrontend(app, deps);

const server = app.listen(config.port, "0.0.0.0", () => {
  console.log(`[statehouse] Listening on http://127.0.0.1:${config.port}`);
  console.log(`[statehouse] Storage: ${config.storageDriver}`);
});

async function shutdown() {
  server.close();
  await pool.end();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
