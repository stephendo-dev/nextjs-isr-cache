/**
 * Wraps a promise with a timeout. Rejects if the promise doesn't resolve within `ms`.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  if (ms <= 0) return promise;

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Operation timed out after ${ms}ms: ${label}`));
    }, ms);

    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

/** Header Next.js uses to carry cache tags on response-cache values. */
export const NEXT_CACHE_TAGS_HEADER = "x-next-cache-tags";

/**
 * Extracts cache tags from a cached value's headers.
 *
 * The fetch cache passes tags via the set context, but the response cache
 * (APP_PAGE / APP_ROUTE / PAGES) embeds them in the `x-next-cache-tags` header
 * as a comma-separated list. This list includes the implicit path tags used by
 * `revalidatePath` (e.g. `_N_T_/posts/1`) as well as explicit `revalidateTag`
 * tags, so storing them is required for either form of revalidation to work.
 */
export function extractCacheTags(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  const headers = (value as { headers?: Record<string, unknown> }).headers;
  const raw = headers?.[NEXT_CACHE_TAGS_HEADER];
  if (typeof raw === "string" && raw.length > 0) {
    return raw
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
  }
  return [];
}

const DEBUG = process.env.NEXT_PRIVATE_DEBUG_CACHE === "1";

export function debugLog(prefix: string, ...args: unknown[]) {
  if (DEBUG) {
    console.log(`[${prefix}]`, ...args);
  }
}

export function warnLog(prefix: string, ...args: unknown[]) {
  console.warn(`[${prefix}]`, ...args);
}
