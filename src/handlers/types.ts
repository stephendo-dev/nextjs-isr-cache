/**
 * Internal Handler interface for cache operations.
 * Each layer (Redis, GCS) implements this interface.
 */
export interface Handler {
  name: string;

  get(key: string, ctx: HandlerGetContext): Promise<StoredCacheEntry | null>;
  set(key: string, entry: StoredCacheEntry, ctx?: HandlerSetContext): Promise<void>;
  revalidateTag(tag: string): Promise<void>;
  delete?(key: string): Promise<void>;
  prepare?(): Promise<void>;
  shutdown?(): Promise<void>;
}

export interface HandlerGetContext {
  implicitTags: string[];
}

export interface HandlerSetContext {
  setOnlyIfNotExists?: boolean;
}

/**
 * The internal stored representation of a cache entry.
 * Buffers are serialized to base64 strings before storage.
 */
export interface StoredCacheEntry {
  /** The serialized IncrementalCacheValue (Buffers converted to base64) */
  value: unknown;
  /** Timestamp in ms when this entry was last modified */
  lastModified: number;
  /** Cache tags associated with this entry */
  tags: string[];
  /** The kind of cached value (FETCH, APP_PAGE, APP_ROUTE, PAGES, REDIRECT, IMAGE) */
  kind: string;
  /** Cache control info for TTL computation */
  cacheControl?: {
    revalidate: number | false;
    expire?: number;
  };
  /** Absolute expiration time in seconds (Unix timestamp) */
  expireAt?: number;
}
