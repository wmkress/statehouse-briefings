import { z } from "zod";

const emailList = z
  .string()
  .optional()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );

const configSchema = z.object({
  nodeEnv: z.enum(["development", "test", "production"]).default("development"),
  port: z.coerce.number().int().positive().default(5000),
  databaseUrl: z.string().min(1, "DATABASE_URL is required"),
  sessionSecret: z.string().min(16, "SESSION_SECRET must be at least 16 characters"),
  resendApiKey: z.string().default(""),
  mailFrom: z.string().min(3).default("Statehouse Briefings <briefings@statehousebriefings.com>"),
  adminEmails: z.array(z.string().email()).default([]),
  openaiApiKey: z.string().default(""),
  ttsVoice: z.string().min(1).default("alloy"),
  ttsModel: z.string().min(1).default("tts-1"),
  appBaseUrl: z.string().url(),
  storageDriver: z.enum(["local", "replit"]),
  storageDir: z.string().min(1).default("./data/uploads"),
  analyticsSrc: z.string().default(""),
  seedSample: z.boolean(),
  disableRateLimit: z.boolean(),
});

export type AppConfig = z.infer<typeof configSchema>;

function flag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return raw === "1" || raw.toLowerCase() === "true" || raw.toLowerCase() === "yes";
}

let cached: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (cached) return cached;
  const nodeEnv = process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test"
    ? process.env.NODE_ENV
    : "development";
  const storageDriver = process.env.STORAGE_DRIVER
    ? process.env.STORAGE_DRIVER
    : process.env.REPL_ID
      ? "replit"
      : "local";
  const parsed = configSchema.safeParse({
    nodeEnv,
    port: process.env.PORT ?? "5000",
    databaseUrl: process.env.DATABASE_URL,
    sessionSecret: process.env.SESSION_SECRET,
    resendApiKey: process.env.RESEND_API_KEY ?? "",
    mailFrom: process.env.MAIL_FROM,
    adminEmails: emailList.parse(process.env.ADMIN_EMAILS),
    openaiApiKey: process.env.OPENAI_API_KEY ?? "",
    ttsVoice: process.env.TTS_VOICE,
    ttsModel: process.env.TTS_MODEL,
    appBaseUrl: (process.env.APP_BASE_URL ?? (nodeEnv === "development" ? `http://127.0.0.1:${process.env.PORT ?? "5000"}` : "")).replace(/\/$/, ""),
    storageDriver,
    storageDir: process.env.STORAGE_DIR,
    analyticsSrc: process.env.ANALYTICS_SRC ?? "",
    seedSample: flag("SEED_SAMPLE", nodeEnv === "development"),
    disableRateLimit: flag("DISABLE_RATE_LIMIT", nodeEnv === "test"),
  });
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n");
    throw new Error(`Invalid environment:\n${message}`);
  }
  cached = parsed.data;
  return cached;
}

export function resetConfigForTests(): void {
  cached = null;
}
