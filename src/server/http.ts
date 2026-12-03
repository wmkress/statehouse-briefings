import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { AppConfig } from "./config.js";
import type { Viewer } from "./services/present.js";

export const SESSION_COOKIE = "sb_session";
export const CSRF_COOKIE = "sb_csrf";

const buckets = new Map<string, { reset: number; count: number }>();

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function cookieOptions(config: AppConfig, httpOnly: boolean) {
  return {
    httpOnly,
    sameSite: "lax" as const,
    secure: config.nodeEnv === "production",
    path: "/",
  };
}

export function readCookie(req: Request, name: string): string | undefined {
  const value = req.cookies?.[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function ensureCsrfCookie(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    let token = readCookie(req, CSRF_COOKIE);
    if (!token) {
      token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      res.cookie(CSRF_COOKIE, token, cookieOptions(config, false));
      req.cookies[CSRF_COOKIE] = token;
    }
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      next();
      return;
    }
    const header = req.get("x-csrf-token");
    if (!header || header !== token) {
      res.status(403).json({ error: "The form expired. Reload the page and try again." });
      return;
    }
    next();
  };
}

export function rateLimit(config: AppConfig, options: { name: string; windowMs: number; max: number }): RequestHandler {
  return (req, res, next) => {
    if (config.disableRateLimit) {
      next();
      return;
    }
    const now = Date.now();
    const key = `${options.name}:${req.ip ?? "unknown"}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.reset < now) {
      bucket = { reset: now + options.windowMs, count: 0 };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > options.max) {
      res.set("Retry-After", String(Math.ceil((bucket.reset - now) / 1000)));
      res.status(429).json({ error: "Too many requests. Please wait a few minutes and try again." });
      return;
    }
    next();
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.viewer?.role === "admin") {
    next();
    return;
  }
  if (req.viewer?.role === "client") {
    res.status(403).json({ error: "This desk is for the firm." });
    return;
  }
  res.status(401).json({ error: "Sign in to continue." });
}

export function viewerOf(req: Request): Viewer {
  return req.viewer ?? { role: "public" };
}
