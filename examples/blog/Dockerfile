# syntax=docker/dockerfile:1
#
# Build context must be the repository root so the example's
# "nextjs-isr-cache": "file:../.." dependency can be resolved against the freshly
# built library. See examples/docker-compose.yml (context: ..).

# ── Stage 1: build the nextjs-isr-cache library ──────────────────────────────
FROM node:22-alpine AS lib
WORKDIR /repo
COPY package.json package-lock.json tsconfig.json tsup.config.ts ./
COPY src ./src
RUN npm ci
RUN npm run build

# ── Stage 2: build + run the example app ─────────────────────────────────────
FROM node:22-alpine AS app
WORKDIR /repo

# Provide the built library (package.json + dist) so file:../.. resolves.
COPY --from=lib /repo/package.json ./package.json
COPY --from=lib /repo/dist ./dist

WORKDIR /repo/examples/blog
COPY examples/blog/package.json ./package.json
# --install-links copies the file: dependency into node_modules (instead of
# symlinking), yielding a self-contained install.
RUN npm install --install-links --no-audit --no-fund

# App source (node_modules / .next excluded via .dockerignore).
COPY examples/blog/ ./
RUN chmod +x entrypoint.sh

# Hermetic production build (NEXT_PHASE guard in cache-handler.mjs means no
# Redis/GCS connection is attempted here).
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
ENTRYPOINT ["./entrypoint.sh"]
