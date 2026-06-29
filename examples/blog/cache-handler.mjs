// Custom Next.js cache handler wiring the tiered Redis (hot) + GCS (cold) cache.
//
// This file is referenced from next.config.mjs via `cacheHandler`. Next.js only
// loads it for production servers (`next start`), so all tiering behaviour here is
// exercised by `next build` + `next start`, never `next dev`.
import { IsrCacheHandler } from "nextjs-isr-cache";

const {
  REDIS_URL = "redis://localhost:6379",
  REDIS_KEY_PREFIX = "isr:",
  GCS_BUCKET = "isr-cache",
  GCS_PREFIX = "isr-cache",
  GCS_PROJECT_ID = "example-project",
  // When set (e.g. http://fake-gcs:4443) we talk to a local emulator with fake
  // credentials. When unset, the GCS client uses Application Default Credentials
  // (e.g. Workload Identity on GKE).
  GCS_API_ENDPOINT,
  // Block the response until Redis is backfilled after a GCS hit. Defaults to
  // `true` in this example so pod-restart recovery is deterministic to observe.
  TIERED_BACKFILL_BLOCKS = "true",
} = process.env;

const usingEmulator = Boolean(GCS_API_ENDPOINT);

// During `next build` there are no Redis/GCS services to talk to, so use a
// no-op handler to keep the build hermetic. The real tiered handler is only
// wired up for the production server (`next start`).
class NoopCacheHandler {
  async get() {
    return null;
  }
  async set() {}
  async revalidateTag() {}
  resetRequestCache() {}
}

function configureHandler() {
  return IsrCacheHandler.configure({
    redis: {
      url: REDIS_URL,
      keyPrefix: REDIS_KEY_PREFIX,
      timeoutMs: 5000,
    },
    gcs: {
      bucketName: GCS_BUCKET,
      projectId: GCS_PROJECT_ID,
      prefix: GCS_PREFIX,
      timeoutMs: 10000,
      ...(GCS_API_ENDPOINT ? { apiEndpoint: GCS_API_ENDPOINT } : {}),
      // The emulator ignores auth, but the GCS client still requires
      // credentials when a custom endpoint is used.
      ...(usingEmulator
        ? {
            credentials: {
              client_email: "example@example.iam.gserviceaccount.com",
              private_key: "not-a-real-key",
            },
          }
        : {}),
    },
    tiered: {
      backfill: true,
      backfillBlocksResponse: TIERED_BACKFILL_BLOCKS !== "false",
    },
  });
}

const handler =
  process.env.NEXT_PHASE === "phase-production-build"
    ? NoopCacheHandler
    : configureHandler();

export default handler;
