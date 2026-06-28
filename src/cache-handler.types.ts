import type { RedisHandlerOptions } from "./handlers/redis.types";
import type { GcsStorageHandlerOptions } from "./handlers/gcs-storage.types";

/**
 * Configuration for the ISR cache handler.
 */
export interface IsrCacheConfig {
  /** Redis (hot cache) configuration */
  redis: RedisHandlerOptions;
  /** Google Cloud Storage (cold/durable cache) configuration */
  gcs: GcsStorageHandlerOptions;
  /** Tiered handler behavior */
  tiered?: {
    /** Backfill Redis when a GCS hit occurs after a Redis miss. Default: true */
    backfill?: boolean;
    /** Wait for backfill to complete before returning. Default: false */
    backfillBlocksResponse?: boolean;
  };
}
