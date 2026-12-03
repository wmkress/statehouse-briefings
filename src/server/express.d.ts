import type { Viewer } from "./services/present.js";

declare global {
  namespace Express {
    interface Request {
      viewer: Viewer;
      cookies: Record<string, string | undefined>;
      file?: {
        buffer: Buffer;
        originalname: string;
        mimetype: string;
        size: number;
      };
    }
  }
}

export {};
