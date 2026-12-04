import { readFileSync } from "node:fs";
import path from "node:path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { AppDeps } from "./deps.js";
import { loadBriefingRow } from "./services/packet.js";
import { escapeHtml } from "./services/html.js";

const DEFAULT_TITLE = "Statehouse Briefings | Kress Hammen Government Affairs";
const DEFAULT_DESCRIPTION =
  "Neutral, on-the-record briefings on Maryland General Assembly committee hearings and state agency meetings. Published weekly by Kress Hammen Government Affairs in Annapolis.";

function organizationJson(deps: AppDeps) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Statehouse Briefings",
    url: deps.config.appBaseUrl,
    description: DEFAULT_DESCRIPTION,
    publisher: {
      "@type": "Organization",
      name: "Kress Hammen Government Affairs",
      url: "https://kresshammen.com",
      address: {
        "@type": "PostalAddress",
        streetAddress: "204 Duke of Gloucester Street",
        addressLocality: "Annapolis",
        addressRegion: "MD",
        postalCode: "21401",
        addressCountry: "US",
      },
    },
  };
}

function analyticsTag(src: string): string {
  if (!src) return "";
  try {
    const url = new URL(src);
    if (url.protocol !== "https:") return "";
    return `<script defer src="${escapeHtml(url.toString())}"></script>`;
  } catch {
    return "";
  }
}

export async function renderHtml(deps: AppDeps, requestPath: string, template: string): Promise<string> {
  const pathOnly = requestPath.split("?")[0] || "/";
  let title = DEFAULT_TITLE;
  let description = DEFAULT_DESCRIPTION;
  let robots = "index,follow";
  let jsonLd: unknown = organizationJson(deps);

  if (pathOnly.startsWith("/admin") || pathOnly.startsWith("/login")) {
    robots = "noindex,nofollow";
    title = pathOnly.startsWith("/admin") ? "Desk | Statehouse Briefings" : "Sign in | Statehouse Briefings";
    description = "Sign in to Statehouse Briefings from Kress Hammen Government Affairs.";
  } else if (pathOnly === "/inquire") {
    title = "Inquire about access | Statehouse Briefings";
    description = "Request access to full Statehouse Briefings from Kress Hammen Government Affairs in Annapolis.";
  } else if (pathOnly.startsWith("/briefings/")) {
    const id = decodeURIComponent(pathOnly.slice("/briefings/".length)).replace(/\/$/, "");
    const row = id ? await loadBriefingRow(deps.db, id) : null;
    if (row && row.week.status === "published") {
      title = `${row.briefing.title} | Statehouse Briefings`;
      description = (row.briefing.summaryBullets[0] || DEFAULT_DESCRIPTION).slice(0, 180);
      jsonLd = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: row.briefing.title,
        datePublished: row.briefing.meetingDate,
        description,
        mainEntityOfPage: `${deps.config.appBaseUrl}/briefings/${row.briefing.id}`,
        publisher: {
          "@type": "Organization",
          name: "Kress Hammen Government Affairs",
          url: "https://kresshammen.com",
        },
      };
    } else {
      robots = "noindex,nofollow";
      title = "Briefing | Statehouse Briefings";
    }
  }

  const canonical = `${deps.config.appBaseUrl}${pathOnly.startsWith("/") ? pathOnly : `/${pathOnly}`}`;
  const image = `${deps.config.appBaseUrl}/images/og-state-house.jpg`;
  return template
    .replaceAll("__TITLE__", escapeHtml(title))
    .replaceAll("__DESCRIPTION__", escapeHtml(description))
    .replaceAll("__CANONICAL__", escapeHtml(canonical))
    .replaceAll("__ROBOTS__", robots)
    .replaceAll("__OG_IMAGE__", escapeHtml(image))
    .replaceAll("__JSONLD__", `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>`)
    .replaceAll("__ANALYTICS__", analyticsTag(deps.config.analyticsSrc));
}

export async function attachFrontend(app: Express, deps: AppDeps): Promise<void> {
  const send = async (requestPath: string, template: string) => renderHtml(deps, requestPath, template);

  if (deps.config.nodeEnv === "production") {
    const dist = path.resolve("dist/client");
    app.use(express.static(dist, { index: false, maxAge: "1h" }));
    app.use(async (req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      if (path.extname(req.path)) return res.status(404).end();
      try {
        const template = readFileSync(path.join(dist, "index.html"), "utf8");
        const html = await send(req.originalUrl, template);
        res.set("Cache-Control", "no-cache").type("html").send(html);
      } catch (error) {
        next(error);
      }
    });
    app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      console.error(error);
      if (!res.headersSent) res.status(500).type("text").send("Something went wrong.");
    });
    return;
  }

  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });
  app.use(vite.middlewares);
  app.use(express.static(path.resolve("public"), { index: false }));
  app.use(async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/api") || req.path.startsWith("/@") || req.path.startsWith("/src") || path.extname(req.path)) {
      return next();
    }
    try {
      const template = readFileSync(path.resolve("index.html"), "utf8");
      const withMeta = await send(req.originalUrl, template);
      const html = await vite.transformIndexHtml(req.originalUrl, withMeta);
      res.status(200).set("Content-Type", "text/html").send(html);
    } catch (error) {
      vite.ssrFixStacktrace(error as Error);
      next(error);
    }
  });
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(error);
    if (!res.headersSent) res.status(500).type("text").send("Something went wrong.");
  });
}
