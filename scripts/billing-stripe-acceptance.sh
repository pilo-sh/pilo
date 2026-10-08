#!/usr/bin/env bash
# Acceptance of a `billing-stripe` image (docs/DEPLOY.md → Acceptance): the adapter contract
# Control and Platform rely on, without a Stripe account. Usage: scripts/billing-stripe-acceptance.sh <image>
set -euo pipefail

IMAGE="${1:?usage: scripts/billing-stripe-acceptance.sh <image>}"
RUN="billing-stripe-acceptance-$$"
PORT="${ACCEPTANCE_ADAPTER_PORT:-3298}"
SECRET="acceptance-stripe-adapter-secret-0123456789"
BASE="http://127.0.0.1:$PORT"
# Runtime hardening Control applies (ADR-011 § 13, #97): read-only root filesystem, no Linux
# capability, no privilege escalation, CPU, memory and PID limits.
HARDENING=(--read-only --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=128 --memory=256m --cpus=0.5)

cleanup() { docker rm -f "$RUN" > /dev/null 2>&1 || true; }
trap cleanup EXIT
fail() {
  echo "FAIL: $*" >&2
  docker logs "$RUN" 2>&1 | tail -20 >&2 || true
  exit 1
}
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "1. contains the adapter only: no Platform code"
docker run --rm "$IMAGE" sh -c 'test ! -e apps/api && test ! -e apps/worker && test ! -e libs/domains' \
  || fail "Platform code in the adapter image"

echo "1b. no package manager in the image (#69)"
docker run --rm --entrypoint sh "$IMAGE" -c 'test ! -e /usr/local/lib/node_modules/npm && ! command -v npm > /dev/null' \
  || fail "a package manager in the adapter image"

echo "2. refuses to start without its secret"
if docker run --rm "${HARDENING[@]}" "$IMAGE" > /dev/null 2>&1; then fail "started without BILLING_ADAPTER_SECRET"; fi

echo "3. starts and reports liveness"
docker run -d --name "$RUN" "${HARDENING[@]}" -p "127.0.0.1:$PORT:8080" -e BILLING_ADAPTER_SECRET="$SECRET" \
  "$IMAGE" > /dev/null
live=""
for _ in $(seq 1 40); do
  if [ "$(status "$BASE/health/live")" = 200 ]; then live=yes; break; fi
  sleep 0.5
done
[ -n "$live" ] || fail "not live"

echo "4. only its own secret is accepted"
[ "$(status "$BASE/v1/describe")" = 401 ] || fail "describe without secret"
[ "$(status -H 'authorization: Bearer wrong' -H 'x-billing-provider-protocol: v1' "$BASE/v1/describe")" = 401 ] \
  || fail "describe with another secret"

echo "5. speaks billing-provider-protocol/v1"
described="$(curl -s -H "authorization: Bearer $SECRET" -H 'x-billing-provider-protocol: v1' "$BASE/v1/describe")"
echo "$described" | grep -q '"protocolVersion":"v1"' || fail "describe: $described"
echo "$described" | grep -q '"provider":"stripe"' || fail "describe: $described"
[ "$(status -H "authorization: Bearer $SECRET" -H 'x-billing-provider-protocol: v2' "$BASE/v1/describe")" = 400 ] \
  || fail "another protocol version accepted"
[ "$(status -X POST -H "authorization: Bearer $SECRET" -H 'x-billing-provider-protocol: v1' \
  -H 'content-type: application/json' -d '{}' "$BASE/v1/operations/verifyCredentials")" = 400 ] \
  || fail "an invalid request accepted"

echo "5b. runs hardened: read-only filesystem, no capability, no privilege escalation (#97)"
docker exec "$RUN" sh -c '! touch /app/.write-test 2> /dev/null && ! touch /tmp/.write-test 2> /dev/null' \
  || fail "can write to its filesystem"
[ "$(docker exec "$RUN" sh -c "grep CapBnd /proc/self/status | tr -d '[:space:]'")" = "CapBnd:0000000000000000" ] \
  || fail "holds Linux capabilities"
docker exec "$RUN" sh -c 'grep -q "^NoNewPrivs:[[:space:]]*1" /proc/self/status' || fail "may gain privileges"

echo "6. runs as non-root"
[ "$(docker exec "$RUN" id -u)" != 0 ] || fail "runs as root"

echo "7. graceful shutdown"
docker stop -t 20 "$RUN" > /dev/null
[ "$(docker inspect -f '{{.State.ExitCode}}' "$RUN")" = 0 ] || fail "exit code"

echo "billing-stripe image accepted"
