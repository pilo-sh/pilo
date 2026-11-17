#!/usr/bin/env bash
# Acceptance of a `platform` image (docs/DEPLOY.md → Acceptance): the contract Control relies
# on, checked without knowing what the application does. With a second image, it also runs the
# billing-stripe adapter next to it (ADR-010) and checks that Platform reaches it.
# Usage: scripts/image-acceptance.sh <platform image> [billing-stripe image]
set -euo pipefail

IMAGE="${1:?usage: scripts/image-acceptance.sh <platform image> [billing-stripe image]}"
ADAPTER_IMAGE="${2:-}"
RUN="platform-acceptance-$$"
NETWORK="$RUN"
PORT="${ACCEPTANCE_PORT:-3299}"
ENV_FILE="$(mktemp)"
# The owner the acceptance creates at first run, with the setup token the API logs (ADR-015 § 4).
OWNER_EMAIL="owner@acceptance.test"
OWNER_PASSWORD="acceptance-owner-password"
SESSION_COOKIE="__Host-platform-console"
INSTANCE_ID="ins_acceptance"
POLICY="$(dirname "$0")/../apps/api/admin-trust-policy.json"
# Runtime hardening Control applies (ADR-011 § 13, #97): read-only root filesystem, no Linux
# capability, no privilege escalation, CPU, memory and PID limits. Every process runs under it.
HARDENING=(--read-only --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=256 --memory=512m --cpus=1)
# Platform and its adapter speak mTLS with distinct workload identities from a test-only instance
# CA (scripts/test-pki.sh, #99), mounted read-only like Control's material would be.
PLATFORM_IDENTITY="acceptance://$INSTANCE_ID/platform"
ADAPTER_IDENTITY="acceptance://$INSTANCE_ID/billing-stripe"
PKI="$(mktemp -d)"
chmod 0755 "$PKI"
WORKLOAD=(-v "$PKI:/run/workload:ro")

cleanup() {
  docker rm -f "$RUN-db" "$RUN-api" "$RUN-worker" "$RUN-stripe" > /dev/null 2>&1 || true
  docker network rm "$NETWORK" > /dev/null 2>&1 || true
  rm -f "$ENV_FILE"
  rm -rf "$PKI"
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
INSTANCE_ID=$INSTANCE_ID
AUTH_SECRET=acceptance-auth-secret-0123456789abcdef0123
LOG_LEVEL=warn
ENV
if [ -n "$ADAPTER_IMAGE" ]; then
  "$(dirname "$0")/test-pki.sh" ca "$PKI" instance
  "$(dirname "$0")/test-pki.sh" leaf "$PKI" instance platform "$PLATFORM_IDENTITY"
  "$(dirname "$0")/test-pki.sh" leaf "$PKI" instance billing-stripe "$ADAPTER_IDENTITY"
  docker run -d --name "$RUN-stripe" "${HARDENING[@]}" --network "$NETWORK" "${WORKLOAD[@]}" -e SECURITY_MODE=mtls \
    -e WORKLOAD_TLS_CERT_FILE=/run/workload/billing-stripe.pem \
    -e WORKLOAD_TLS_KEY_FILE=/run/workload/billing-stripe.key \
    -e WORKLOAD_TLS_TRUST_FILE=/run/workload/instance.ca.pem \
    -e PEER_IDENTITY="$PLATFORM_IDENTITY" "$ADAPTER_IMAGE" > /dev/null
  cat >> "$ENV_FILE" << ENV
WORKLOAD_TLS_CERT_FILE=/run/workload/platform.pem
WORKLOAD_TLS_KEY_FILE=/run/workload/platform.key
WORKLOAD_TLS_TRUST_FILE=/run/workload/instance.ca.pem
BILLING_ADAPTER_STRIPE_URL=https://$RUN-stripe:8080
BILLING_ADAPTER_STRIPE_SECURITY_MODE=mtls
BILLING_ADAPTER_STRIPE_PEER_IDENTITY=$ADAPTER_IDENTITY
ENV
fi

echo "2. api and worker as the non-superuser application role"
docker run -d --name "$RUN-api" "${HARDENING[@]}" --network "$NETWORK" -p "127.0.0.1:$PORT:3000" \
  "${WORKLOAD[@]}" --env-file "$ENV_FILE" "$IMAGE" > /dev/null
docker run -d --name "$RUN-worker" "${HARDENING[@]}" --network "$NETWORK" "${WORKLOAD[@]}" --env-file "$ENV_FILE" \
  "$IMAGE" node apps/worker/dist/main.js > /dev/null
# Up to 60 s: under the hardening's CPU limit a loaded host starts the API slowly.
ready=""
for _ in $(seq 1 120); do
  if curl -sf "http://127.0.0.1:$PORT/health/ready" > /dev/null; then ready=yes; break; fi
  sleep 0.5
done
[ -n "$ready" ] || fail "api not ready"

echo "3. first run: the setup token from the logs creates the owner, whose session reads the database"
setup_token="$(docker logs "$RUN-api" 2>&1 | grep -oE '/console/setup#[A-Za-z0-9_-]+' | head -1 | cut -d'#' -f2)"
[ -n "$setup_token" ] || fail "no setup token in the api logs"
setup_headers="$(mktemp)"
setup_body="$(curl -s -D "$setup_headers" -H 'content-type: application/json' \
  -d "{\"token\":\"$setup_token\",\"email\":\"$OWNER_EMAIL\",\"name\":\"Owner\",\"password\":\"$OWNER_PASSWORD\"}" \
  "http://127.0.0.1:$PORT/v1/admin/setup")"
session="$(grep -i "^set-cookie: $SESSION_COOKIE=" "$setup_headers" | head -1 | sed -E "s/^[^=]*=([^;]*).*/\1/")"
rm -f "$setup_headers"
[ -n "$session" ] || fail "setup opened no session: $setup_body"
csrf_token="$(echo "$setup_body" | grep -oE '"csrfToken":"[^"]+"' | cut -d'"' -f4)"
[ -n "$csrf_token" ] || fail "setup returned no CSRF token: $setup_body"
admin_get() { curl -s -H "Cookie: $SESSION_COOKIE=$session" "$@"; }
status="$(admin_get -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/v1/admin/organizations/settings")"
[ "$status" = 200 ] || fail "admin request answered $status"
status="$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' \
  -d "{\"token\":\"$setup_token\",\"email\":\"again@acceptance.test\",\"name\":\"Again\",\"password\":\"$OWNER_PASSWORD\"}" \
  "http://127.0.0.1:$PORT/v1/admin/setup")"
[ "$status" = 409 ] || fail "a spent setup token answered $status"
status="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Cookie: $SESSION_COOKIE=$session" \
  -H 'content-type: application/json' -d '{"code":"ACCEPTANCE"}' \
  "http://127.0.0.1:$PORT/v1/admin/early-access/profiles")"
[ "$status" = 403 ] || fail "a change without the CSRF token answered $status"
status="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Cookie: $SESSION_COOKIE=$session" \
  -H "x-csrf-token: $csrf_token" -H 'content-type: application/json' -d '{"code":"ACCEPTANCE"}' \
  "http://127.0.0.1:$PORT/v1/admin/early-access/profiles")"
[ "$status" = 201 ] || fail "a change with the CSRF token answered $status"

if [ -n "$ADAPTER_IMAGE" ]; then
  echo "3b. platform reaches its billing-stripe adapter over mTLS (protocol v1)"
  adapters=""
  for _ in $(seq 1 20); do
    adapters="$(admin_get "http://127.0.0.1:$PORT/v1/admin/billing/adapters")"
    if echo "$adapters" | grep -q '"compatible":true'; then break; fi
    sleep 0.5
  done
  echo "$adapters" | grep -q '"compatible":true' || fail "adapter not compatible: $adapters"
fi

echo "3c. the image trusts the release's admin trust policy only (ADR-013)"
docker exec "$RUN-api" cat apps/api/admin-trust-policy.json | diff -q - "$POLICY" > /dev/null \
  || fail "admin trust policy differs from the release's"

echo "3d. the api serves the admin console, and nothing else under the API's paths"
root="$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "http://127.0.0.1:$PORT/")"
[ "$root" = "302 http://127.0.0.1:$PORT/console/" ] || fail "root answered $root"
page="$(curl -sf "http://127.0.0.1:$PORT/console/customers")" || fail "console page not served"
echo "$page" | grep -q '<div id="__nuxt"' || fail "console page is not the console"
asset="$(echo "$page" | grep -oE '/console/_nuxt/[A-Za-z0-9._-]+\.js' | head -1)"
[ -n "$asset" ] || fail "console page names no asset"
curl -sf -D - -o /dev/null "http://127.0.0.1:$PORT$asset" | grep -qi '^cache-control: public, max-age=31536000, immutable' \
  || fail "console asset $asset not served immutable"
status="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/v1/console")"
[ "$status" = 401 ] || [ "$status" = 404 ] || fail "an API path answered $status"
docker exec "$RUN-api" sh -c 'test ! -e apps/console/app && test ! -e apps/console/node_modules && test ! -e apps/console/.output/server' \
  || fail "console sources, dependencies or server bundle in the image"

echo "4. the worker stays up"
sleep 3
[ "$(docker inspect -f '{{.State.Running}}' "$RUN-worker")" = true ] || fail "worker stopped"

echo "5. no provider SDK in the platform image (ADR-010)"
docker exec "$RUN-api" sh -c '! ls node_modules/.pnpm | grep -q "^stripe@"' || fail "stripe SDK in the image"

echo "5c. no development tool, test helper nor package manager in the image (#69, #99)"
docker exec "$RUN-api" sh -c '! ls node_modules/.pnpm | grep -qE "^(drizzle-kit|vitest|vite|tsx|esbuild)@|^@(vitest|esbuild|esbuild-kit)\+" \
  && test ! -e libs/shared/testing && test ! -e /usr/local/lib/node_modules/npm && ! command -v npm > /dev/null' \
  || fail "development tools, test helpers or a package manager in the image"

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
  if docker run --rm "${HARDENING[@]}" --network "$NETWORK" "${WORKLOAD[@]}" --env-file "$ENV_FILE" -e INSTANCE_ID=ins_other \
    "$IMAGE" $command > /dev/null 2>&1; then
    fail "$command started with another INSTANCE_ID"
  fi
done

if [ -n "$ADAPTER_IMAGE" ]; then
  echo "8. mtls without its material or the adapter's identity never starts (#99)"
  for broken in WORKLOAD_TLS_KEY_FILE=/run/workload/absent.key \
    WORKLOAD_TLS_KEY_FILE=/run/workload/billing-stripe.key BILLING_ADAPTER_STRIPE_PEER_IDENTITY=; do
    for command in "node apps/api/dist/main.js" "node apps/worker/dist/main.js"; do
      # shellcheck disable=SC2086
      if docker run --rm "${HARDENING[@]}" --network "$NETWORK" "${WORKLOAD[@]}" --env-file "$ENV_FILE" -e "$broken" \
        "$IMAGE" $command > /dev/null 2>&1; then
        fail "$command started with $broken"
      fi
    done
  done
fi

echo "platform image accepted"
