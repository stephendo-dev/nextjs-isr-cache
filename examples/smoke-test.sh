#!/usr/bin/env bash
#
# End-to-end smoke test for the nextjs-isr-cache tiered cache handler.
#
# Prerequisite: the stack is running, e.g.
#     docker compose up --build --wait
#
# Then:
#     ./smoke-test.sh
#
# Verifies: cold MISS -> hot HIT -> shared cache across replicas ->
# on-demand revalidation -> pod-restart recovery from GCS + backfill.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE="docker compose -f ${SCRIPT_DIR}/docker-compose.yml"

LB="${LB_URL:-http://localhost:3000}"
APP1="${APP1_URL:-http://localhost:3001}"
APP2="${APP2_URL:-http://localhost:3002}"
POST="/posts/1"

pass=0
fail=0

green() { printf '\033[32m%s\033[0m\n' "$1"; }
red()   { printf '\033[31m%s\033[0m\n' "$1"; }
bold()  { printf '\n\033[1m%s\033[0m\n' "$1"; }

assert_eq() { # label expected actual
  if [ "$2" = "$3" ]; then green "  PASS: $1 ($2)"; pass=$((pass + 1));
  else red "  FAIL: $1 — expected '$2', got '$3'"; fail=$((fail + 1)); fi
}
assert_ne() { # label a b
  if [ "$2" != "$3" ]; then green "  PASS: $1 ('$2' != '$3')"; pass=$((pass + 1));
  else red "  FAIL: $1 — both '$2'"; fail=$((fail + 1)); fi
}

# Fetch a URL and echo the value of an HTML data-attribute.
attr() { # url attr
  curl -fsS "$1" | grep -o "$2=\"[^\"]*\"" | head -1 | sed -E "s/.*=\"([^\"]*)\"/\1/"
}

# Extract a data-attribute from already-fetched HTML (single request per step).
field() { # html attr
  echo "$1" | grep -o "$2=\"[^\"]*\"" | head -1 | sed -E "s/.*=\"([^\"]*)\"/\1/"
}

revalidate() { # query
  curl -fsS -X POST "${LB}/api/revalidate?$1" >/dev/null
  sleep 1
}

wait_ok() { # url
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null "$1"; then return 0; fi
    sleep 1
  done
  red "timed out waiting for $1"; exit 1
}

bold "0. Warm-up / clean slate (regenerate ${POST} freshly on app1)"
wait_ok "${LB}/api/whoami"
# Ensure the page exists (first-run cold generation via fallback: 'blocking'),
# then force a fresh, app1-generated copy so the run starts from a known,
# non-stale state regardless of any prior run.
curl -fsS -o /dev/null "${APP1}${POST}" || true
curl -fsS -X POST "${APP1}/api/revalidate?path=${POST}" >/dev/null
sleep 1
green "  ready"

bold "1. Cold start — first hit generates and stores the page"
html1="$(curl -fsS "${APP1}${POST}")"
gen1="$(field "$html1" data-generated-at)"
by1="$(field "$html1" data-generated-by)"
green "  generated-at=${gen1} generated-by=${by1}"
[ -n "$gen1" ] && { green "  PASS: page rendered"; pass=$((pass+1)); } || { red "  FAIL: empty render"; fail=$((fail+1)); }

bold "2. Hot HIT — same replica returns the cached page unchanged"
gen2="$(attr "${APP1}${POST}" data-generated-at)"
assert_eq "generated-at frozen on cache hit" "$gen1" "$gen2"

bold "3. Shared cache — the OTHER replica serves the same cached page"
html_other="$(curl -fsS "${APP2}${POST}")"
gen_other="$(field "$html_other" data-generated-at)"
by_other="$(field "$html_other" data-generated-by)"
assert_eq "app2 returns app1's generated-at" "$gen1" "$gen_other"
assert_eq "app2 reports app1 as the generator" "$by1" "$by_other"

bold "4. On-demand revalidation — res.revalidate(path) busts the cache"
revalidate "path=${POST}"
gen3="$(attr "${APP1}${POST}" data-generated-at)"
assert_ne "generated-at changes after revalidate" "$gen1" "$gen3"

bold "5. Pod-restart recovery — flush hot tier, serve from GCS + backfill"
prev="$gen3"
$COMPOSE restart redis >/dev/null 2>&1
# Wait for redis to be healthy and the hot tier empty again.
for _ in $(seq 1 30); do
  if $COMPOSE exec -T redis redis-cli ping >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 1
recovered="$(attr "${APP1}${POST}" data-generated-at)"
assert_eq "page recovered from GCS after redis flush" "$prev" "$recovered"

# Confirm Redis was backfilled (the page entry exists again under the prefix).
keys="$($COMPOSE exec -T redis redis-cli --scan --pattern 'isr:/posts/*' 2>/dev/null | head -1 || true)"
[ -n "$keys" ] && { green "  PASS: Redis backfilled (e.g. ${keys})"; pass=$((pass+1)); } \
                || { red "  FAIL: Redis not backfilled"; fail=$((fail+1)); }

bold "Result: ${pass} passed, ${fail} failed"
[ "$fail" -eq 0 ] || exit 1
