import { and, eq, gt, isNull, lt } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import type { AppDeps } from "../deps.js";
import { allowlist, magicLinks, sessions, users } from "../db/schema.js";
import { asyncHandler, cookieOptions, rateLimit, readCookie, SESSION_COOKIE, viewerOf } from "../http.js";
import { randomToken, safeNextPath, sha256 } from "../services/crypto.js";
import type { Viewer } from "../services/present.js";

const requestSchema = z.object({
  email: z.string().trim().email().max(200),
  next: z.string().optional(),
});

const LINK_MINUTES = 15;

function sendTo(res: Response, path: string): void {
  res.redirect(303, path);
}

export function registerAuthRoutes(app: Express, deps: AppDeps): void {
  app.get("/api/csrf", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/auth/me", (req, res) => {
    const viewer = viewerOf(req);
    if (viewer.role === "public" || !viewer.email) {
      res.json({ user: null });
      return;
    }
    res.json({ user: { email: viewer.email, role: viewer.role } });
  });

  app.post(
    "/api/auth/request",
    rateLimit(deps.config, { name: "magic", windowMs: 15 * 60 * 1000, max: 5 }),
    asyncHandler(async (req, res) => {
      const parsed = requestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Enter the email address the firm has on file." });
        return;
      }
      const email = parsed.data.email.toLowerCase();
      const nextPath = safeNextPath(parsed.data.next);
      const isAdmin = deps.config.adminEmails.includes(email);
      const listed = isAdmin
        ? [{ email }]
        : await deps.db.select({ email: allowlist.email }).from(allowlist).where(eq(allowlist.email, email));
      if (listed.length === 0) {
        res.json({
          result: "request_access",
          message: "That email is not on the client list. Ask the firm for access and we will write back.",
        });
        return;
      }

      const token = randomToken();
      const id = crypto.randomUUID();
      await deps.db.delete(magicLinks).where(and(eq(magicLinks.email, email), lt(magicLinks.expiresAt, new Date())));
      await deps.db.insert(magicLinks).values({
        id,
        email,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + LINK_MINUTES * 60 * 1000),
        requestIp: req.ip ? sha256(`${deps.config.sessionSecret}:${req.ip}`).slice(0, 24) : null,
        nextPath,
      });
      const url = `${deps.config.appBaseUrl}/api/auth/verify?token=${encodeURIComponent(token)}`;
      try {
        await deps.email.send({
          to: email,
          subject: "Your Statehouse Briefings sign-in link",
          text: [
            "A sign-in link was requested for Statehouse Briefings.",
            `It expires in ${LINK_MINUTES} minutes and works once.`,
            "",
            url,
            "",
            "If you did not ask for this, you can ignore the message.",
            "",
            "Kress Hammen Government Affairs",
            "Annapolis, Maryland",
          ].join("\n"),
        });
      } catch (error) {
        await deps.db.delete(magicLinks).where(eq(magicLinks.id, id));
        console.error(error);
        res.status(503).json({ error: "The sign-in note could not be sent. Please try again shortly." });
        return;
      }
      res.json({ result: "sent" });
    }),
  );

  app.get(
    "/api/auth/verify",
    asyncHandler(async (req, res) => {
      const token = typeof req.query.token === "string" ? req.query.token : "";
      if (!token) {
        sendTo(res, "/login?error=invalid");
        return;
      }
      const tokenHash = sha256(token);
      const consumed = await deps.db
        .update(magicLinks)
        .set({ usedAt: new Date() })
        .where(and(eq(magicLinks.tokenHash, tokenHash), isNull(magicLinks.usedAt), gt(magicLinks.expiresAt, new Date())))
        .returning();
      if (consumed.length !== 1) {
        const existing = await deps.db.select().from(magicLinks).where(eq(magicLinks.tokenHash, tokenHash));
        const row = existing[0];
        if (!row) sendTo(res, "/login?error=invalid");
        else if (row.usedAt) sendTo(res, "/login?error=used");
        else sendTo(res, "/login?error=expired");
        return;
      }
      await establishSession(deps, res, consumed[0].email, consumed[0].nextPath ?? "/");
    }),
  );

  app.post(
    "/api/auth/logout",
    asyncHandler(async (req, res) => {
      const token = readCookie(req, SESSION_COOKIE);
      if (token) await deps.db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
      res.clearCookie(SESSION_COOKIE, cookieOptions(deps.config, true));
      res.json({ ok: true });
    }),
  );
}

async function establishSession(deps: AppDeps, res: Response, email: string, nextPath: string): Promise<void> {
  const role = deps.config.adminEmails.includes(email) ? "admin" : "client";
  const existing = await deps.db.select().from(users).where(eq(users.email, email));
  let userId = existing[0]?.id;
  if (!userId) {
    userId = crypto.randomUUID();
    await deps.db.insert(users).values({
      id: userId,
      email,
      role,
      feedToken: randomToken(16),
      lastLoginAt: new Date(),
    });
  } else {
    await deps.db.update(users).set({ role, lastLoginAt: new Date() }).where(eq(users.id, userId));
  }
  const token = randomToken();
  await deps.db.insert(sessions).values({
    id: crypto.randomUUID(),
    userId,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(deps.config, true), maxAge: 30 * 24 * 60 * 60 * 1000 });
  sendTo(res, safeNextPath(nextPath));
}

export async function resolveViewer(deps: AppDeps, req: Request): Promise<Viewer> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return { role: "public" };
  const rows = await deps.db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, sha256(token)));
  const row = rows[0];
  if (!row || row.session.expiresAt.getTime() < Date.now()) return { role: "public" };
  const email = row.user.email;
  if (deps.config.adminEmails.includes(email)) return { role: "admin", userId: row.user.id, email };
  const listed = await deps.db.select({ email: allowlist.email }).from(allowlist).where(eq(allowlist.email, email));
  if (listed.length === 0) return { role: "public" };
  return { role: "client", userId: row.user.id, email };
}
