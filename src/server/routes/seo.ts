import { eq } from "drizzle-orm";
import type { Express } from "express";
import type { AppDeps } from "../deps.js";
import { briefings, weeks } from "../db/schema.js";
import { escapeHtml } from "../services/html.js";

export function registerSeoRoutes(app: Express, deps: AppDeps): void {
  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(
      [
        "User-agent: *",
        "Allow: /",
        "Disallow: /admin",
        "Disallow: /api",
        "Disallow: /login",
        "",
        `Sitemap: ${deps.config.appBaseUrl}/sitemap.xml`,
        "",
      ].join("\n"),
    );
  });

  app.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const published = await deps.db.select().from(weeks).where(eq(weeks.status, "published"));
      const weekSet = new Set(published.map((week) => week.weekOf));
      const rows = await deps.db.select({ id: briefings.id, weekOf: briefings.weekOf }).from(briefings);
      const urls = ["/", "/inquire", ...rows.filter((row) => weekSet.has(row.weekOf)).map((row) => `/briefings/${row.id}`)];
      const body = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls.map((path) => `  <url><loc>${escapeHtml(`${deps.config.appBaseUrl}${path}`)}</loc></url>`),
        "</urlset>",
        "",
      ].join("\n");
      res.type("application/xml").send(body);
    } catch (error) {
      next(error);
    }
  });
}
