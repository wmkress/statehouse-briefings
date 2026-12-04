import type { AppConfig } from "./config.js";
import type { AppDb } from "./db/client.js";
import type { EmailSender } from "./services/email.js";
import type { StorageAdapter } from "./services/storage.js";
import type { TtsProvider } from "./services/tts.js";

export type AppDeps = {
  db: AppDb;
  storage: StorageAdapter;
  email: EmailSender;
  tts: TtsProvider;
  config: AppConfig;
};
