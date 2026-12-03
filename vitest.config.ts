import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve("src/shared"),
    },
  },
  test: {
    environment: "node",
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgres://statehouse:statehouse@127.0.0.1:5432/statehouse_test",
      SESSION_SECRET: "test-session-secret-value",
      APP_BASE_URL: "http://127.0.0.1:5000",
      ADMIN_EMAILS: "admin@example.com",
      MAIL_FROM: "Statehouse Briefings <briefings@example.com>",
      TTS_VOICE: "alloy",
      TTS_MODEL: "tts-1",
      STORAGE_DRIVER: "local",
      STORAGE_DIR: "./data/test-uploads",
      DISABLE_RATE_LIMIT: "1",
      SEED_SAMPLE: "false",
      RESEND_API_KEY: "",
      OPENAI_API_KEY: "",
    },
  },
});
