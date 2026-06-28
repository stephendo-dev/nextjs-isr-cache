import Redis, { Cluster } from "ioredis";
import type { Handler, StoredCacheEntry, HandlerGetContext } from "./types";
import type { RedisHandlerOptions } from "./redis.types";
import { withTimeout, debugLog, warnLog } from "../helpers/tags";

export type { RedisHandlerOptions } from "./redis.types";

const LOG_PREFIX = "redis";

/**
 * Creates a Redis-based cache handler using ioredis.
 * Supports both standalone Redis and Redis Cluster.
 */
export function createRedisHandler(options: RedisHandlerOptions): Handler {
  const {
    keyPrefix = "",
    timeoutMs = 5000,
    revalidateTagQuerySize = 10_000,
  } = options;

  const tagsKey = `${keyPrefix}__tags__`;
  const tagsTtlKey = `${keyPrefix}__tags_ttl__`;
  const revalidatedKey = `${keyPrefix}__revalidated__`;

  // Create the ioredis client
  let client: Redis | Cluster;

  if (options.cluster && options.cluster.length > 0) {
    client = new Cluster(options.cluster, {
      ...options.clusterOptions,
      redisOptions: {
        password: options.password,
        db: options.db,
        ...options.clusterOptions?.redisOptions,
      },
    });
  } else if (options.url) {
    client = new Redis(options.url, { db: options.db });
  } else {
    client = new Redis({
      host: options.host ?? "localhost",
      port: options.port ?? 6379,
      password: options.password,
      db: options.db ?? 0,
    });
  }

  function assertReady(): void {
    if (client.status !== "ready" && client.status !== "connect") {
      throw new Error(`Redis client not ready (status: ${client.status})`);
    }
  }

  async function op<T>(promise: Promise<T>, label: string): Promise<T> {
    if (timeoutMs <= 0) return promise;
    return withTimeout(promise, timeoutMs, label);
  }

  return {
    name: "redis",

    async get(key: string, { implicitTags }: HandlerGetContext): Promise<StoredCacheEntry | null> {
      assertReady();
      debugLog(LOG_PREFIX, `get: ${key}`);

      const raw = await op(client.get(`${keyPrefix}${key}`), `GET ${key}`);
      if (!raw) return null;

      let entry: StoredCacheEntry;
      try {
        entry = JSON.parse(raw);
      } catch {
        return null;
      }

      // Check if tag tracking still has this key (hasn't been cleaned up)
      const tagExists = await op(
        client.hexists(tagsKey, key),
        `HEXISTS tags ${key}`,
      );
      if (!tagExists) {
        await op(client.del(`${keyPrefix}${key}`), `DEL stale ${key}`);
        return null;
      }

      // Check revalidation timestamps for all associated tags
      const combinedTags = [...new Set([...entry.tags, ...implicitTags])];
      if (combinedTags.length > 0) {
        const revalidationTimes = await op(
          client.hmget(revalidatedKey, ...combinedTags),
          `HMGET revalidated`,
        );

        for (const timeStr of revalidationTimes) {
          if (timeStr && parseInt(timeStr, 10) > entry.lastModified) {
            debugLog(LOG_PREFIX, `get: tag revalidated for ${key}`);
            await op(client.del(`${keyPrefix}${key}`), `DEL revalidated ${key}`);
            return null;
          }
        }
      }

      debugLog(LOG_PREFIX, `get: hit ${key}`);
      return entry;
    },

    async set(key: string, entry: StoredCacheEntry): Promise<void> {
      assertReady();
      debugLog(LOG_PREFIX, `set: ${key}`);

      const serialized = JSON.stringify(entry);
      const pipeline = client.pipeline();

      // Store the value
      if (entry.expireAt) {
        pipeline.set(`${keyPrefix}${key}`, serialized);
        pipeline.expireat(`${keyPrefix}${key}`, entry.expireAt);
      } else {
        pipeline.set(`${keyPrefix}${key}`, serialized);
      }

      // Store tags mapping
      pipeline.hset(tagsKey, key, JSON.stringify(entry.tags));

      // Store TTL mapping
      if (entry.expireAt) {
        pipeline.hset(tagsTtlKey, key, entry.expireAt.toString());
      }

      await op(pipeline.exec(), `SET+HSET ${key}`);
    },

    async revalidateTag(tag: string): Promise<void> {
      assertReady();
      debugLog(LOG_PREFIX, `revalidateTag: ${tag}`);

      // Mark the tag as revalidated
      await op(
        client.hset(revalidatedKey, tag, Date.now().toString()),
        `HSET revalidated ${tag}`,
      );

      // Scan for all keys that have this tag
      const keysToDelete: string[] = [];
      const tagFieldsToDelete: string[] = [];
      let cursor = "0";

      do {
        const [nextCursor, fields] = await op(
          client.hscan(tagsKey, cursor, "COUNT", revalidateTagQuerySize),
          `HSCAN tags`,
        );
        cursor = nextCursor;

        for (let i = 0; i < fields.length; i += 2) {
          const field = fields[i];
          const value = fields[i + 1];
          try {
            const tags: string[] = JSON.parse(value);
            if (tags.includes(tag)) {
              keysToDelete.push(`${keyPrefix}${field}`);
              tagFieldsToDelete.push(field);
            }
          } catch {
            // Skip malformed entries
          }
        }
      } while (cursor !== "0");

      if (keysToDelete.length === 0) return;

      // Delete the cache entries and clean up tag/ttl hashes
      const pipeline = client.pipeline();
      pipeline.del(...keysToDelete);
      pipeline.hdel(tagsKey, ...tagFieldsToDelete);
      pipeline.hdel(tagsTtlKey, ...tagFieldsToDelete);
      await op(pipeline.exec(), `DEL batch ${keysToDelete.length} keys`);

      debugLog(LOG_PREFIX, `revalidateTag: deleted ${keysToDelete.length} entries for ${tag}`);
    },

    async delete(key: string): Promise<void> {
      assertReady();
      const pipeline = client.pipeline();
      pipeline.del(`${keyPrefix}${key}`);
      pipeline.hdel(tagsKey, key);
      pipeline.hdel(tagsTtlKey, key);
      await op(pipeline.exec(), `DELETE ${key}`);
    },

    async prepare(): Promise<void> {
      // Garbage collect expired tag entries
      debugLog(LOG_PREFIX, "prepare: cleaning expired tags");
      let cursor = "0";
      const now = Math.floor(Date.now() / 1000);
      const expiredKeys: string[] = [];

      do {
        const [nextCursor, fields] = await op(
          client.hscan(tagsTtlKey, cursor, "COUNT", revalidateTagQuerySize),
          "HSCAN ttl cleanup",
        );
        cursor = nextCursor;

        for (let i = 0; i < fields.length; i += 2) {
          const field = fields[i];
          const ttl = parseInt(fields[i + 1], 10);
          if (ttl > 0 && ttl < now) {
            expiredKeys.push(field);
          }
        }
      } while (cursor !== "0");

      if (expiredKeys.length > 0) {
        const pipeline = client.pipeline();
        pipeline.hdel(tagsKey, ...expiredKeys);
        pipeline.hdel(tagsTtlKey, ...expiredKeys);
        pipeline.del(...expiredKeys.map((k) => `${keyPrefix}${k}`));
        await op(pipeline.exec(), `cleanup ${expiredKeys.length} expired`);
        debugLog(LOG_PREFIX, `prepare: cleaned ${expiredKeys.length} expired entries`);
      }
    },

    async shutdown(): Promise<void> {
      await client.quit();
    },
  };
}
