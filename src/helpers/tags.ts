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

const DEBUG = process.env.NEXT_PRIVATE_DEBUG_CACHE === "1";

export function debugLog(prefix: string, ...args: unknown[]) {
  if (DEBUG) {
    console.log(`[${prefix}]`, ...args);
  }
}

export function warnLog(prefix: string, ...args: unknown[]) {
  console.warn(`[${prefix}]`, ...args);
}
