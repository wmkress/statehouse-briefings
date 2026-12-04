import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export type StoredObject = {
  body: Buffer;
  contentType: string;
};

export interface StorageAdapter {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

const KEY = /^briefings\/[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function assertStorageKey(key: string): void {
  if (!KEY.test(key) || key.includes("..")) {
    throw new Error("Invalid storage key");
  }
}

export function contentTypeFor(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  return "application/octet-stream";
}

export class LocalDiskStorage implements StorageAdapter {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    assertStorageKey(key);
    const full = path.resolve(this.root, key);
    const base = path.resolve(this.root);
    if (full !== base && !full.startsWith(base + path.sep)) {
      throw new Error("Invalid storage key");
    }
    return full;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body);
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      const body = await readFile(this.resolve(key));
      return { body, contentType: contentTypeFor(key) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }
}

export class MemoryStorage implements StorageAdapter {
  private readonly files = new Map<string, StoredObject>();

  async put(key: string, body: Buffer, contentType = contentTypeFor(key)): Promise<void> {
    assertStorageKey(key);
    this.files.set(key, { body, contentType });
  }

  async get(key: string): Promise<StoredObject | null> {
    assertStorageKey(key);
    return this.files.get(key) ?? null;
  }

  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    this.files.delete(key);
  }
}

type ReplitResult<T> = { ok: boolean; value?: T; error?: { message?: string } };

function asBuffer(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (Array.isArray(value) && value.length > 0) return asBuffer(value[0]);
  throw new Error("Unexpected object storage payload");
}

export class ReplitObjectStorage implements StorageAdapter {
  private client: {
    uploadFromBytes: (name: string, body: Buffer) => Promise<ReplitResult<null>>;
    downloadAsBytes: (name: string) => Promise<ReplitResult<unknown>>;
    delete: (name: string) => Promise<ReplitResult<null>>;
  } | null = null;

  constructor(readonly bucketId: string) {}

  private async getClient() {
    if (this.client) return this.client;
    const imported = await import("@replit/object-storage");
    const Client = imported.Client;
    this.client = new Client({ bucketId: this.bucketId });
    return this.client;
  }

  async put(key: string, body: Buffer): Promise<void> {
    assertStorageKey(key);
    const client = await this.getClient();
    const result = await client.uploadFromBytes(key, body);
    if (result && result.ok === false) {
      throw new Error(result.error?.message || "Object storage upload failed");
    }
  }

  async get(key: string): Promise<StoredObject | null> {
    assertStorageKey(key);
    const client = await this.getClient();
    const result = await client.downloadAsBytes(key);
    if (!result.ok) {
      const message = result.error?.message?.toLowerCase() ?? "";
      if (message.includes("not found") || message.includes("no such")) return null;
      throw new Error(result.error?.message || "Object storage download failed");
    }
    return { body: asBuffer(result.value), contentType: contentTypeFor(key) };
  }

  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    const client = await this.getClient();
    const result = await client.delete(key);
    if (result && result.ok === false) {
      const message = result.error?.message?.toLowerCase() ?? "";
      if (message.includes("not found") || message.includes("no such")) return;
      throw new Error(result.error?.message || "Object storage delete failed");
    }
  }
}

/** Explicit override, then the bucket id Replit sets when App Storage is provisioned, then a common alias. */
export const REPLIT_BUCKET_ENV_VARS = [
  "STORAGE_BUCKET_ID",
  "DEFAULT_OBJECT_STORAGE_BUCKET_ID",
  "REPLIT_DEFAULT_BUCKET_ID",
] as const;

const REPLIT_DEFAULT_BUCKET_URL = "http://127.0.0.1:1106/object-storage/default-bucket";

export function bucketIdFromEnv(env: NodeJS.ProcessEnv): { id: string; source: (typeof REPLIT_BUCKET_ENV_VARS)[number] } | null {
  for (const source of REPLIT_BUCKET_ENV_VARS) {
    const id = env[source]?.trim();
    if (id) return { id, source };
  }
  return null;
}

/** Same default-bucket lookup as `@replit/object-storage`, ignoring a blank id. */
export async function bucketIdFromReplitSidecar(
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl(REPLIT_DEFAULT_BUCKET_URL, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return null;
    const body = (await response.json()) as { bucketId?: unknown };
    const id = typeof body?.bucketId === "string" ? body.bucketId.trim() : "";
    return id || null;
  } catch {
    return null;
  }
}

export type StorageOptions = {
  env?: NodeJS.ProcessEnv;
  lookupDefaultBucket?: () => Promise<string | null>;
};

export async function createStorage(
  driver: "local" | "replit",
  storageDir: string,
  options: StorageOptions = {},
): Promise<StorageAdapter> {
  const directory = path.resolve(storageDir);
  if (driver !== "replit") return new LocalDiskStorage(directory);

  const env = options.env ?? process.env;
  const fromEnv = bucketIdFromEnv(env);
  const bucketId = fromEnv?.id ?? (await (options.lookupDefaultBucket ?? bucketIdFromReplitSidecar)());
  if (!bucketId) {
    console.warn(
      `[statehouse] No Replit App Storage bucket is configured (STORAGE_BUCKET_ID, DEFAULT_OBJECT_STORAGE_BUCKET_ID, or REPLIT_DEFAULT_BUCKET_ID). Storing files on local disk at ${directory}.`,
    );
    return new LocalDiskStorage(directory);
  }
  return new ReplitObjectStorage(bucketId);
}
