import os from "node:os";

// Server-only helpers. This module imports `node:os`, so it must never be
// imported by client-rendered code — only from getStaticProps/getStaticPaths
// and API routes (both server-only). Keeping it out of `lib.ts` ensures the
// Pages Router client bundle never tries to resolve `node:os`.

/** Hostname of the replica handling the current work (pod identity). */
export function hostname(): string {
  return process.env.HOSTNAME || os.hostname();
}
