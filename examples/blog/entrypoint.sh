#!/bin/sh
set -e

# Make sure the GCS bucket exists (no-op against real GCS) before serving.
node scripts/ensure-bucket.mjs

# Hand off to the Next.js production server (custom cache handler is active here).
exec ./node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
