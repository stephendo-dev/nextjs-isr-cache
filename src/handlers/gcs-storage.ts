import { Storage } from "@google-cloud/storage";
import type { Handler, StoredCacheEntry, HandlerGetContext } from "./types";
import type { GcsStorageHandlerOptions, GcsRevalidationMarker } from "./gcs-storage.types";
import { withTimeout, debugLog, warnLog } from "../helpers/tags";

export type { GcsStorageHandlerOptions } from "./gcs-storage.types";

const LOG_PREFIX = "gcs";

/**
 * Creates a GCS-based durable cache handler.
 * Uses marker-based tag revalidation for concurrency safety.
 */
export function createGcsHandler(options: GcsStorageHandlerOptions): Handler {
  const {
    bucketName,
    projectId,
    credentials,
    apiEndpoint,
    prefix = "cache",
    timeoutMs = 10_000,
  } = options;

  const storage = new Storage({
    projectId,
    ...(credentials ? { credentials } : {}),
    ...(apiEndpoint ? { apiEndpoint } : {}),
  });
  const bucket = storage.bucket(bucketName);

  const entriesPrefix = `${prefix}/entries`;
  const revalidatedPrefix = `${prefix}/__revalidated__`;

  function entryPath(key: string): string {
    return `${entriesPrefix}/${key}`;
  }

  function revalidationPath(tag: string): string {
    return `${revalidatedPrefix}/${encodeURIComponent(tag)}`;
  }

  async function download(path: string): Promise<string | null> {
    try {
      const [content] = await withTimeout(
        bucket.file(path).download(),
        timeoutMs,
        `download ${path}`,
      );
      return content.toString("utf-8");
    } catch (err: any) {
      if (err?.code === 404) return null;
      warnLog(LOG_PREFIX, `download failed: ${path}`, err?.message);
      return null;
    }
  }

  async function upload(path: string, content: string, opts?: { ifGenerationMatch?: number }): Promise<boolean> {
    try {
      const saveOpts: Parameters<ReturnType<typeof bucket.file>["save"]>[1] = {
        contentType: "application/json",
        resumable: false,
      };
      if (opts?.ifGenerationMatch !== undefined) {
        saveOpts.preconditionOpts = { ifGenerationMatch: opts.ifGenerationMatch };
      }
      await withTimeout(
        bucket.file(path).save(content, saveOpts),
        timeoutMs,
        `upload ${path}`,
      );
      return true;
    } catch (err: any) {
      if (err?.code === 412) {
        debugLog(LOG_PREFIX, `upload: already exists (NX): ${path}`);
        return false;
      }
      warnLog(LOG_PREFIX, `upload failed: ${path}`, err?.message);
      return false;
    }
  }

  async function isRevalidated(tags: string[], lastModified: number): Promise<boolean> {
    if (tags.length === 0) return false;

    const checks = tags.map(async (tag) => {
      const raw = await download(revalidationPath(tag));
      if (!raw) return false;
      try {
        const marker: GcsRevalidationMarker = JSON.parse(raw);
        return marker.revalidatedAt > lastModified;
      } catch {
        return false;
      }
    });

    const results = await Promise.all(checks);
    return results.some(Boolean);
  }

  return {
    name: "gcs-storage",

    async get(key: string, { implicitTags }: HandlerGetContext): Promise<StoredCacheEntry | null> {
      debugLog(LOG_PREFIX, `get: ${key}`);

      const raw = await download(entryPath(key));
      if (!raw) return null;

      let entry: StoredCacheEntry;
      try {
        entry = JSON.parse(raw);
      } catch {
        return null;
      }

      // Check expiration
      if (entry.expireAt) {
        const now = Math.floor(Date.now() / 1000);
        if (now >= entry.expireAt) {
          debugLog(LOG_PREFIX, `get: expired ${key}`);
          return null;
        }
      }

      // Check tag revalidation
      const combinedTags = [...new Set([...entry.tags, ...implicitTags])];
      if (await isRevalidated(combinedTags, entry.lastModified)) {
        debugLog(LOG_PREFIX, `get: revalidated ${key}`);
        return null;
      }

      debugLog(LOG_PREFIX, `get: hit ${key}`);
      return entry;
    },

    async set(key: string, entry: StoredCacheEntry): Promise<void> {
      debugLog(LOG_PREFIX, `set: ${key}`);
      const serialized = JSON.stringify(entry);
      await upload(entryPath(key), serialized);
    },

    async revalidateTag(tag: string): Promise<void> {
      debugLog(LOG_PREFIX, `revalidateTag: ${tag}`);
      const marker: GcsRevalidationMarker = { revalidatedAt: Date.now() };
      await upload(revalidationPath(tag), JSON.stringify(marker));
    },

    async delete(key: string): Promise<void> {
      debugLog(LOG_PREFIX, `delete: ${key}`);
      try {
        await withTimeout(
          bucket.file(entryPath(key)).delete({ ignoreNotFound: true }),
          timeoutMs,
          `delete ${key}`,
        );
      } catch (err: any) {
        if (err?.code !== 404) {
          warnLog(LOG_PREFIX, `delete failed: ${key}`, err?.message);
        }
      }
    },

    async prepare(): Promise<void> {
      debugLog(LOG_PREFIX, "prepare: verifying bucket");
      try {
        const [exists] = await withTimeout(bucket.exists(), timeoutMs, "bucket.exists()");
        if (!exists) {
          warnLog(LOG_PREFIX, `bucket "${bucketName}" does not exist`);
        }
      } catch (err: any) {
        warnLog(LOG_PREFIX, "prepare failed:", err?.message);
      }
    },
  };
}
