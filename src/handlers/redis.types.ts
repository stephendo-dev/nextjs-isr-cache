import type { ClusterOptions, ClusterNode } from "ioredis";

export interface RedisHandlerOptions {
  /** Redis URL (e.g., redis://localhost:6379). Alternative to host/port. */
  url?: string;
  /** Redis host. Used if url is not provided. */
  host?: string;
  /** Redis port. Default: 6379 */
  port?: number;
  /** Redis password. */
  password?: string;
  /** Redis database number. Default: 0 */
  db?: number;
  /** Cluster nodes. If provided, uses ioredis Cluster client. */
  cluster?: ClusterNode[];
  /** Cluster-specific options. */
  clusterOptions?: ClusterOptions;
  /** Key prefix for all cache keys. Default: '' */
  keyPrefix?: string;
  /** Timeout in ms for Redis operations. Default: 5000 */
  timeoutMs?: number;
  /** HSCAN batch size for tag revalidation. Default: 10000 */
  revalidateTagQuerySize?: number;
}
