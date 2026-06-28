import type { Handler, StoredCacheEntry, HandlerGetContext, HandlerSetContext } from "./types";
import { debugLog } from "../helpers/tags";

const LOG_PREFIX = "tiered";

export interface TieredHandlerOptions {
  hot: Handler;
  cold: Handler;
  backfill?: boolean;
  backfillBlocksResponse?: boolean;
}

/**
 * Creates a tiered cache handler: hot (Redis) + cold (GCS) with backfill.
 */
export function createTieredHandler({
  hot,
  cold,
  backfill = true,
  backfillBlocksResponse = false,
}: TieredHandlerOptions): Handler {
  return {
    name: `tiered(${hot.name}+${cold.name})`,

    async get(key: string, ctx: HandlerGetContext): Promise<StoredCacheEntry | null> {
      // Try hot layer
      try {
        const hotResult = await hot.get(key, ctx);
        if (hotResult) {
          debugLog(LOG_PREFIX, `get: hot hit ${key}`);
          return hotResult;
        }
      } catch (err) {
        debugLog(LOG_PREFIX, `get: hot error ${key}`, err);
      }

      // Try cold layer
      let coldResult: StoredCacheEntry | null;
      try {
        coldResult = await cold.get(key, ctx);
      } catch (err) {
        debugLog(LOG_PREFIX, `get: cold error ${key}`, err);
        return null;
      }

      if (!coldResult) {
        debugLog(LOG_PREFIX, `get: miss both ${key}`);
        return null;
      }

      debugLog(LOG_PREFIX, `get: cold hit ${key}, backfill=${backfill}`);

      // Backfill hot layer
      if (backfill) {
        const p = hot.set(key, coldResult).catch((err) => {
          debugLog(LOG_PREFIX, `get: backfill failed ${key}`, err);
        });
        if (backfillBlocksResponse) await p;
      }

      return coldResult;
    },

    async set(key: string, entry: StoredCacheEntry, ctx?: HandlerSetContext): Promise<void> {
      debugLog(LOG_PREFIX, `set: ${key}`);
      const results = await Promise.allSettled([
        hot.set(key, entry, ctx),
        cold.set(key, entry, ctx),
      ]);
      if (results[0].status === "rejected") {
        debugLog(LOG_PREFIX, `set: hot failed ${key}`, results[0].reason);
      }
      if (results[1].status === "rejected") {
        debugLog(LOG_PREFIX, `set: cold failed ${key}`, results[1].reason);
      }
    },

    async revalidateTag(tag: string): Promise<void> {
      debugLog(LOG_PREFIX, `revalidateTag: ${tag}`);
      const results = await Promise.allSettled([
        hot.revalidateTag(tag),
        cold.revalidateTag(tag),
      ]);
      if (results[0].status === "rejected") {
        debugLog(LOG_PREFIX, `revalidateTag: hot failed ${tag}`, results[0].reason);
      }
      if (results[1].status === "rejected") {
        debugLog(LOG_PREFIX, `revalidateTag: cold failed ${tag}`, results[1].reason);
      }
    },

    async delete(key: string): Promise<void> {
      debugLog(LOG_PREFIX, `delete: ${key}`);
      await Promise.allSettled([hot.delete?.(key), cold.delete?.(key)]);
    },

    async prepare(): Promise<void> {
      debugLog(LOG_PREFIX, "prepare");
      await Promise.allSettled([hot.prepare?.(), cold.prepare?.()]);
    },

    async shutdown(): Promise<void> {
      await Promise.allSettled([hot.shutdown?.(), cold.shutdown?.()]);
    },
  };
}
