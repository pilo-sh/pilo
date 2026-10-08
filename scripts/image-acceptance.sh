#!/usr/bin/env bash
# Acceptance of a `platform` image (docs/DEPLOY.md → Acceptance): the contract Control relies
# on, checked without knowing what the application does. With a second image, it also runs the
# billing-stripe adapter next to it (ADR-010) and checks that Platform reaches it.
# Usage: scripts/image-acceptance.sh <platform image> [billing-stripe image]
set -euo pipefail

IMAGE="${1:?usage: scripts/image-acceptance.sh <platform image> [billing-stripe image]}"
ADAPTER_IMAGE="${2:-}"
ADAPTER_SECRET="acceptance-stripe-adapter-secret-0123456789"
RUN="platform-acceptance-$$"
NETWORK="$RUN"
PORT="${ACCEPTANCE_PORT:-3299}"
ENV_FILE="$(mktemp)"
ADMIN_SECRET="acceptance-admin-secret-0123456789abcdef"
INSTANCE_ID="ins_acceptance"
POLICY="$(dirname "$0")/../apps/api/admin-trust-policy.json"
# Runtime hardening Control applies (ADR-011 § 13, #97): read-only root filesystem, no Linux
# capability, no privilege escalation, CPU, memory and PID limits. Every process runs under it.
HARDENING=(--read-only --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=256 --memory=512m --cpus=1)

cleanup() {
  docker rm -f "$RUN-db" "$RUN-api" "$RUN-worker" "$RUN-stripe" > /dev/null 2>&1 || true
  docker network rm "$NETWORK" > /dev/null 2>&1 || true
  rm -f "$ENV_FILE"
}
trap cleanup EXIT
fail() {
  echo "FAIL: $*" >&2
  docker logs "$RUN-api" 2>&1 | tail -20 >&2 || true
  docker logs "$RUN-worker" 2>&1 | tail -20 >&2 || true
  exit 1
}
psql_admin() { docker exec "$RUN-db" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

docker network create "$NETWORK" > /dev/null
docker run -d --name "$RUN-db" --network "$NETWORK" -e POSTGRES_PASSWORD=root postgres:17-alpine > /dev/null
for _ in $(seq 1 60); do
  if docker exec "$RUN-db" pg_isready -U postgres > /dev/null 2>&1; then break; fi
  sleep 1
done
sleep 2
psql_admin -c "create database platform" \
  -c "create role app login password 'app' nosuperuser nobypassrls"

echo "1. migration job on a fresh database"
migrate() {
  docker run --rm "${HARDENING[@]}" --network "$NETWORK" \
    -e DATABASE_URL="postgres://postgres:root@$RUN-db:5432/platform" -e INSTANCE_ID="$1" \
    "$IMAGE" node tools/migrate/dist/migrate.js > /dev/null 2>&1
}
migrate "$INSTANCE_ID" || fail "migration job"
psql_admin -d platform -c "grant usage on schema public, pgboss to app;
  grant select, insert, update, delete on all tables in schema public, pgboss to app;
  grant usage on all sequences in schema public, pgboss to app;"

cat > "$ENV_FILE" << ENV
DATABASE_URL=postgres://app:app@$RUN-db:5432/platform
ENCRYPTION_KEY=bG9jYWwtZGV2ZWxvcG1lbnQta2V5LWNoYW5nZS1tZSE=
ADMIN_SECRET=$ADMIN_SECRET
INSTANCE_ID=$INSTANCE_ID
AUTH_SECRET=acceptance-auth-secret-0123456789abcdef0123
LOG_LEVEL=warn
ENV
if [ -n "$ADAPTER_IMAGE" ]; then
  docker run -d --name "$RUN-stripe" "${HARDENING[@]}" --network "$NETWORK" \
    -e BILLING_ADAPTER_SECRET="$ADAPTER_SECRET" "$ADAPTER_IMAGE" > /dev/null
  printf 'BILLING_ADAPTER_STRIPE_URL=http://%s:8080\nBILLING_ADAPTER_STRIPE_SECRET=%s\n' \
    "$RUN-stripe" "$ADAPTER_SECRET" >> "$ENV_FILE"
fi

echo "2. api and worker as the non-superuser application role"
docker run -d --name "$RUN-api" "${HARDENING[@]}" --network "$NETWORK" -p "127.0.0.1:$PORT:3000" \
  --env-file "$ENV_FILE" "$IMAGE" > /dev/null
docker run -d --name "$RUN-worker" "${HARDENING[@]}" --network "$NETWORK" --env-file "$ENV_FILE" \
  "$IMAGE" node apps/worker/dist/main.js > /dev/null
ready=""
for _ in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:$PORT/health/ready" > /dev/null; then ready=yes; break; fi
  sleep 0.5
done
[ -n "$ready" ] || fail "api not ready"

echo "3. an authenticated request reads the database"
status="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $ADMIN_SECRET" \
  "http://127.0.0.1:$PORT/v1/admin/organizations/settings")"
[ "$status" = 200 ] || fail "admin request answered $status"

if [ -n "$ADAPTER_IMAGE" ]; then
  echo "3b. platform reaches its billing-stripe adapter (protocol v1)"
  adapters=""
  for _ in $(seq 1 20); do
    adapters="$(curl -s -H "Authorization: Bearer $ADMIN_SECRET" "http://127.0.0.1:$PORT/v1/admin/billing/adapters")"
    if echo "$adapters" | grep -q '"compatible":true'; then break; fi
    sleep 0.5
  done
  echo "$adapters" | grep -q '"compatible":true' || fail "adapter not compatible: $adapters"
fi

echo "3c. the image trusts the release's admin trust policy only (ADR-013)"
docker exec "$RUN-api" cat apps/api/admin-trust-policy.json | diff -q - "$POLICY" > /dev/null \
  || fail "admin trust policy differs from the release's"

echo "4. the worker stays up"
sleep 3
[ "$(docker inspect -f '{{.State.Running}}' "$RUN-worker")" = true ] || fail "worker stopped"

echo "5. no provider SDK in the platform image (ADR-010)"
docker exec "$RUN-api" sh -c '! ls node_modules/.pnpm | grep -q "^stripe@"' || fail "stripe SDK in the image"

echo "5c. no development tool nor package manager in the image (#69)"
docker exec "$RUN-api" sh -c '! ls node_modules/.pnpm | grep -qE "^(drizzle-kit|vitest|vite|tsx|esbuild)@|^@(vitest|esbuild|esbuild-kit)\+" \
  && test ! -e /usr/local/lib/node_modules/npm && ! command -v npm > /dev/null' \
  || fail "development tools or a package manager in the image"

echo "5d. processes run hardened: read-only filesystem, no capability, no privilege escalation (#97)"
for role in api worker; do
  docker exec "$RUN-$role" sh -c '! touch /app/.write-test 2> /dev/null && ! touch /tmp/.write-test 2> /dev/null' \
    || fail "$role can write to its filesystem"
  [ "$(docker exec "$RUN-$role" sh -c "grep CapBnd /proc/self/status | tr -d '[:space:]'")" = "CapBnd:0000000000000000" ] \
    || fail "$role holds Linux capabilities"
  docker exec "$RUN-$role" sh -c 'grep -q "^NoNewPrivs:[[:space:]]*1" /proc/self/status' \
    || fail "$role may gain privileges"
done

echo "5b. processes run as non-root"
for role in api worker; do
  [ "$(docker exec "$RUN-$role" id -u)" != 0 ] || fail "$role runs as root"
done

echo "6. graceful shutdown"
for role in api worker; do
  docker stop -t 20 "$RUN-$role" > /dev/null
  [ "$(docker inspect -f '{{.State.ExitCode}}' "$RUN-$role")" = 0 ] || fail "$role exit code"
done

echo "7. the instance identity is immutable (ADR-013)"
migrate ins_other && fail "migration job accepted another INSTANCE_ID"
for command in "node apps/api/dist/main.js" "node apps/worker/dist/main.js"; do
  # shellcheck disable=SC2086
  if docker run --rm "${HARDENING[@]}" --network "$NETWORK" --env-file "$ENV_FILE" -e INSTANCE_ID=ins_other \
    "$IMAGE" $command > /dev/null 2>&1; then
    fail "$command started with another INSTANCE_ID"
  fi
done

echo "platform image accepted"
