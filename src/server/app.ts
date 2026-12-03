import cookieParser from "cookie-parser";
import express, { type ErrorRequestHandler, type Express } from "express";
import helmet from "helmet";
import type { AppDeps } from "./deps.js";

function analyticsOriginOf(src: string): string | null {
  if (!src) return null;
  try {
    const url = new URL(src);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}
import { ensureCsrfCookie } from "./http.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerAuthRoutes, resolveViewer } from "./routes/auth.js";
import { registerLibraryRoutes } from "./routes/library.js";
import { registerSeoRoutes } from "./routes/seo.js";

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  const analyticsOrigin = analyticsOriginOf(deps.config.analyticsSrc);
  app.use(
    helmet({
      contentSecurityPolicy: deps.config.nodeEnv === "production"
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: analyticsOrigin ? ["'self'", analyticsOrigin] : ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              fontSrc: ["'self'", "data:"],
              imgSrc: ["'self'", "data:"],
              mediaSrc: ["'self'"],
              connectSrc: analyticsOrigin ? ["'self'", analyticsOrigin] : ["'self'"],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));
  app.use(ensureCsrfCookie(deps.config));
  app.use(async (req, _res, next) => {
    try {
      req.viewer = await resolveViewer(deps, req);
      next();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  registerAuthRoutes(app, deps);
  registerLibraryRoutes(app, deps);
  registerAdminRoutes(app, deps);
  registerSeoRoutes(app, deps);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof SyntaxError && "body" in error) {
      res.status(400).json({ error: "The request body was not valid JSON." });
      return;
    }
    if (typeof error === "object" && error && "code" in error && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "That packet is larger than 40 MB." });
      return;
    }
    console.error(error);
    if (!res.headersSent) res.status(500).json({ error: "Something went wrong." });
  };
  app.use(onError);
  return app;
}
