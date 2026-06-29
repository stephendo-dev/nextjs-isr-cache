import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Wire in the tiered ISR cache handler. Only used in production
  // (`next start`), never in `next dev`.
  //
  // Must be an ABSOLUTE path: `next start` re-reads this config and resolves the
  // handler relative to `.next/`, so a bare "./cache-handler.mjs" would be
  // looked up (incorrectly) at ".next/cache-handler.mjs".
  cacheHandler: path.join(__dirname, "cache-handler.mjs"),
  // Disable Next's in-memory LRU so every get/set goes through our handler.
  // This makes the Redis + GCS tiering observable.
  cacheMaxMemorySize: 0,
};

export default nextConfig;
