import type {
  CacheHandler as NextCacheHandler,
  CacheHandlerContext,
  CacheHandlerValue,
} from "next/dist/server/lib/incremental-cache";
import type {
  IncrementalCacheValue,
  GetIncrementalFetchCacheContext,
  GetIncrementalResponseCacheContext,
  SetIncrementalFetchCacheContext,
  SetIncrementalResponseCacheContext,
} from "next/dist/server/response-cache";
import type { IsrCacheConfig } from "./cache-handler.types";
import type { Handler, StoredCacheEntry } from "./handlers/types";
import { createRedisHandler } from "./handlers/redis";
import { createGcsHandler } from "./handlers/gcs-storage";
import { createTieredHandler } from "./handlers/tiered";
import { serializeBuffers, deserializeBuffers } from "./helpers/buffer";
import { debugLog, extractCacheTags } from "./helpers/tags";

const LOG_PREFIX = "isr-cache";

/**
 * Next.js CacheHandler implementation with tiered caching (Redis + GCS).
 *
 * Usage:
 * ```js
 * // cache-handler.mjs
 * import { IsrCacheHandler } from 'nextjs-isr-cache';
 * export default IsrCacheHandler.configure({ redis: {...}, gcs: {...} });
 * ```
 *
 * ```js
 * // next.config.mjs
 * export default { cacheHandler: './cache-handler.mjs', cacheMaxMemorySize: 0 };
 * ```
 */
export class IsrCacheHandler implements NextCacheHandler {
  // Static configuration set by configure()
  private static _config: IsrCacheConfig | null = null;
  private static _handler: Handler | null = null;
  private static _initPromise: Promise<void> | null = null;

  // Instance state
  private revalidatedTags: string[];

  /**
   * Configures the cache handler and returns the class for use as Next.js cacheHandler.
   * This must be called before the class is instantiated by Next.js.
   */
  static configure(config: IsrCacheConfig): typeof IsrCacheHandler {
    IsrCacheHandler._config = config;
    return IsrCacheHandler;
  }

  /**
   * Constructor called by Next.js when it creates the cache handler instance.
   * Context includes serverDistDir, dev mode flag, revalidated tags, etc.
   */
  constructor(ctx: CacheHandlerContext) {
    this.revalidatedTags = ctx?.revalidatedTags ?? [];
    // Trigger lazy initialization
    this._ensureInitialized();
  }

  /**
   * Lazily initializes the tiered handler (singleton across instances).
   */
  private _ensureInitialized(): Promise<void> {
    if (IsrCacheHandler._handler) {
      return Promise.resolve();
    }

    if (IsrCacheHandler._initPromise) {
      return IsrCacheHandler._initPromise;
    }

    const config = IsrCacheHandler._config;
    if (!config) {
      throw new Error(
        "nextjs-isr-cache: IsrCacheHandler.configure() must be called before use. " +
        "See https://github.com/your-repo/nextjs-isr-cache for setup instructions."
      );
    }

    IsrCacheHandler._initPromise = this._initialize(config);
    return IsrCacheHandler._initPromise;
  }

  private async _initialize(config: IsrCacheConfig): Promise<void> {
    debugLog(LOG_PREFIX, "initializing handlers...");

    const redisHandler = createRedisHandler(config.redis);
    const gcsHandler = createGcsHandler(config.gcs);
    const tieredHandler = createTieredHandler({
      hot: redisHandler,
      cold: gcsHandler,
      backfill: config.tiered?.backfill ?? true,
      backfillBlocksResponse: config.tiered?.backfillBlocksResponse ?? false,
    });

    // Run prepare hooks
    await tieredHandler.prepare?.();

    IsrCacheHandler._handler = tieredHandler;
    debugLog(LOG_PREFIX, "initialized successfully");
  }

  private async _getHandler(): Promise<Handler> {
    await this._ensureInitialized();
    return IsrCacheHandler._handler!;
  }

  /**
   * Retrieves a cached value.
   * Called by Next.js for ISR page lookups and fetch cache lookups.
   */
  async get(
    cacheKey: string,
    ctx?: GetIncrementalFetchCacheContext | GetIncrementalResponseCacheContext,
  ): Promise<CacheHandlerValue | null> {
    const handler = await this._getHandler();

    // Gather implicit tags from context (only present in fetch cache context)
    const implicitTags = [
      ...(ctx && "tags" in ctx && ctx.tags ? ctx.tags : []),
      ...(ctx && "softTags" in ctx && ctx.softTags ? ctx.softTags : []),
      ...this.revalidatedTags,
    ];

    const entry = await handler.get(cacheKey, { implicitTags });
    if (!entry) return null;

    // Deserialize buffers back from base64
    const value = deserializeBuffers(entry.value) as IncrementalCacheValue;

    return {
      lastModified: entry.lastModified,
      value,
    };
  }

  /**
   * Stores a value in the cache.
   * Called by Next.js after rendering an ISR page or completing a cached fetch.
   */
  async set(
    cacheKey: string,
    data: IncrementalCacheValue | null,
    ctx?: SetIncrementalFetchCacheContext | SetIncrementalResponseCacheContext,
  ): Promise<void> {
    if (data === null) return;

    const handler = await this._getHandler();

    // Determine the kind
    const kind = data.kind;

    // Extract tags. The fetch cache provides them via ctx.tags; the response
    // cache (APP_PAGE / APP_ROUTE / PAGES) embeds them in the cached value's
    // x-next-cache-tags header. Merge both so revalidateTag and revalidatePath
    // can invalidate page/route entries, not just fetch entries.
    const ctxTags = ctx && "tags" in ctx && Array.isArray(ctx.tags) ? ctx.tags : [];
    const headerTags = extractCacheTags(data);
    const tags = [...new Set([...ctxTags, ...headerTags])];

    // Compute expiration (cacheControl only present in response cache context)
    let expireAt: number | undefined;
    const cacheControl = ctx && "cacheControl" in ctx
      ? (ctx as SetIncrementalResponseCacheContext).cacheControl
      : undefined;
    if (cacheControl && cacheControl.revalidate !== false) {
      const revalidateSeconds = cacheControl.revalidate as number;
      const expireSeconds = cacheControl.expire ?? Math.ceil(revalidateSeconds * 1.5);
      expireAt = Math.floor(Date.now() / 1000) + expireSeconds;
    }

    // Serialize Buffers to base64 for storage
    const serializedValue = serializeBuffers(data);

    const entry: StoredCacheEntry = {
      value: serializedValue,
      lastModified: Date.now(),
      tags,
      kind,
      cacheControl: cacheControl ? {
        revalidate: cacheControl.revalidate,
        expire: cacheControl.expire,
      } : undefined,
      expireAt,
    };

    await handler.set(cacheKey, entry);
  }

  /**
   * Revalidates cache entries by tag.
   * Called by Next.js when revalidateTag() or revalidatePath() is invoked.
   */
  async revalidateTag(
    tags: string | string[],
  ): Promise<void> {
    const handler = await this._getHandler();
    const tagList = typeof tags === "string" ? [tags] : tags;

    await Promise.all(tagList.map((tag) => handler.revalidateTag(tag)));
  }

  /**
   * Resets per-request cache. No-op since we use shared Redis.
   */
  resetRequestCache(): void {
    // No-op: Redis is shared across requests, no per-request state to clear
  }
}
