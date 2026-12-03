declare module "multer" {
  import type { RequestHandler } from "express";

  type StorageEngine = {
    _handleFile: (req: unknown, file: unknown, callback: (error?: unknown, info?: unknown) => void) => void;
    _removeFile: (req: unknown, file: unknown, callback: (error: unknown) => void) => void;
  };

  interface Multer {
    single(fieldName: string): RequestHandler;
  }

  interface Options {
    storage?: StorageEngine;
    limits?: { fileSize?: number; files?: number };
  }

  function multer(options?: Options): Multer;

  namespace multer {
    function memoryStorage(): StorageEngine;
  }

  export default multer;
}
