import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { PracticeArea } from "../../shared/practice-areas.js";
import type { SourceLink, TimestampMark } from "../../shared/briefing.js";

export const userRole = pgEnum("user_role", ["client", "admin"]);
export const weekStatus = pgEnum("week_status", ["draft", "published"]);
export const inquiryStatus = pgEnum("inquiry_status", ["new", "reviewed", "closed"]);

/**
 * Phase 1 columns reserved so later work does not need a redesign:
 * - users.feed_token: private podcast RSS
 * - users.digest_opt_in: optional weekly digest
 * - users.external_crm_id and allowlist.external_crm_id: CRM link
 * - briefings.body_plain: full-text archive search
 * None of these are exposed in the phase 1 interface.
 */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  role: userRole("role").notNull().default("client"),
  name: text("name"),
  organization: text("organization"),
  feedToken: text("feed_token").unique(),
  digestOptIn: boolean("digest_opt_in").notNull().default(false),
  externalCrmId: text("external_crm_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

export const allowlist = pgTable("allowlist", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  organization: text("organization"),
  notes: text("notes"),
  externalCrmId: text("external_crm_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: text("created_by"),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const magicLinks = pgTable(
  "magic_links",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    requestIp: text("request_ip"),
    nextPath: text("next_path"),
  },
  (table) => [index("magic_links_email_idx").on(table.email)],
);

export const weeks = pgTable("weeks", {
  weekOf: date("week_of", { mode: "string" }).primaryKey(),
  status: weekStatus("status").notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const briefings = pgTable(
  "briefings",
  {
    id: text("id").primaryKey(),
    weekOf: date("week_of", { mode: "string" })
      .notNull()
      .references(() => weeks.weekOf, { onDelete: "cascade" }),
    body: text("body").notNull(),
    title: text("title").notNull(),
    meetingDate: date("meeting_date", { mode: "string" }).notNull(),
    tags: jsonb("tags").$type<PracticeArea[]>().notNull(),
    summaryBullets: jsonb("summary_bullets").$type<string[]>().notNull(),
    bodyHtml: text("body_html").notNull(),
    bodyPlain: text("body_plain").notNull().default(""),
    sources: jsonb("sources").$type<SourceLink[]>().notNull(),
    recordingUrl: text("recording_url"),
    timestamps: jsonb("timestamps").$type<TimestampMark[]>().notNull(),
    docxKey: text("docx_key"),
    pdfKey: text("pdf_key"),
    summaryAudioKey: text("summary_audio_key"),
    fullAudioKey: text("full_audio_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("briefings_week_idx").on(table.weekOf),
    index("briefings_meeting_date_idx").on(table.meetingDate),
  ],
);

export const inquiries = pgTable(
  "inquiries",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    organization: text("organization").notNull(),
    email: text("email").notNull(),
    practiceAreas: jsonb("practice_areas").$type<string[]>().notNull(),
    message: text("message").notNull(),
    status: inquiryStatus("status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    ipHash: text("ip_hash"),
  },
  (table) => [index("inquiries_created_idx").on(table.createdAt)],
);

export const schema = {
  users,
  allowlist,
  sessions,
  magicLinks,
  weeks,
  briefings,
  inquiries,
};

export const truncateForTests = sql`TRUNCATE TABLE sessions, magic_links, briefings, inquiries, allowlist, users, weeks RESTART IDENTITY CASCADE`;
