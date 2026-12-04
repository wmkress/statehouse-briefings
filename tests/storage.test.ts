import { describe, expect, it } from "vitest";
import {
  bucketIdFromEnv,
  bucketIdFromReplitSidecar,
  createStorage,
  LocalDiskStorage,
  ReplitObjectStorage,
} from "../src/server/services/storage.js";

describe("Replit storage bucket", () => {
  it("prefers STORAGE_BUCKET_ID, then the ids Replit sets", () => {
    expect(
      bucketIdFromEnv({
        STORAGE_BUCKET_ID: " explicit-bucket ",
        DEFAULT_OBJECT_STORAGE_BUCKET_ID: "provisioned-bucket",
        REPLIT_DEFAULT_BUCKET_ID: "alias-bucket",
      }),
    ).toEqual({ id: "explicit-bucket", source: "STORAGE_BUCKET_ID" });

    expect(
      bucketIdFromEnv({
        DEFAULT_OBJECT_STORAGE_BUCKET_ID: "provisioned-bucket",
        REPLIT_DEFAULT_BUCKET_ID: "alias-bucket",
      }),
    ).toEqual({ id: "provisioned-bucket", source: "DEFAULT_OBJECT_STORAGE_BUCKET_ID" });

    expect(bucketIdFromEnv({ REPLIT_DEFAULT_BUCKET_ID: "alias-bucket" })).toEqual({
      id: "alias-bucket",
      source: "REPLIT_DEFAULT_BUCKET_ID",
    });

    expect(bucketIdFromEnv({ STORAGE_BUCKET_ID: "  ", DEFAULT_OBJECT_STORAGE_BUCKET_ID: "" })).toBeNull();
  });

  it("ignores a blank sidecar bucket id", async () => {
    const fetchImpl = async () => new Response(JSON.stringify({ bucketId: "  " }), { status: 200 });
    expect(await bucketIdFromReplitSidecar(fetchImpl)).toBeNull();
    const missing = async () => {
      throw new Error("connect ECONNREFUSED");
    };
    expect(await bucketIdFromReplitSidecar(missing)).toBeNull();
    const present = async () => new Response(JSON.stringify({ bucketId: "replit-objstore-sidecar" }), { status: 200 });
    expect(await bucketIdFromReplitSidecar(present)).toBe("replit-objstore-sidecar");
  });

  it("falls back to local disk when no bucket is configured", async () => {
    const warnings: string[] = [];
    const original = console.warn;
    console.warn = (message?: unknown) => {
      warnings.push(String(message));
    };
    try {
      const storage = await createStorage("replit", "./data/uploads", {
        env: {},
        lookupDefaultBucket: async () => null,
      });
      expect(storage).toBeInstanceOf(LocalDiskStorage);
      expect(warnings.join("\n")).toContain("DEFAULT_OBJECT_STORAGE_BUCKET_ID");
      expect(warnings.join("\n")).toContain("local disk");
    } finally {
      console.warn = original;
    }
  });

  it("uses the provisioned bucket and does not ask the sidecar", async () => {
    let sidecarCalls = 0;
    const storage = await createStorage("replit", "./data/uploads", {
      env: { DEFAULT_OBJECT_STORAGE_BUCKET_ID: "replit-objstore-provisioned" },
      lookupDefaultBucket: async () => {
        sidecarCalls += 1;
        return "from-sidecar";
      },
    });
    expect(storage).toBeInstanceOf(ReplitObjectStorage);
    expect((storage as ReplitObjectStorage).bucketId).toBe("replit-objstore-provisioned");
    expect(sidecarCalls).toBe(0);
  });

  it("uses the sidecar bucket when no env var is set", async () => {
    const storage = await createStorage("replit", "./data/uploads", {
      env: {},
      lookupDefaultBucket: async () => "replit-objstore-sidecar",
    });
    expect(storage).toBeInstanceOf(ReplitObjectStorage);
    expect((storage as ReplitObjectStorage).bucketId).toBe("replit-objstore-sidecar");
  });
});
