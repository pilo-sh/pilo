#!/usr/bin/env bash
# Acceptance of a `platform` image (docs/DEPLOY.md → Acceptance): the contract an operator relies
# on, checked without knowing what the application does.
# Usage: scripts/image-acceptance.sh <platform image>
set -euo pipefail

IMAGE="${1:?usage: scripts/image-acceptance.sh <platform image>}"
RUN="platform-acceptance-$$"
NETWORK="$RUN"
PORT="${ACCEPTANCE_PORT:-3299}"
ENV_FILE="$(mktemp)"
# The owner the acceptance creates at first run, with the setup token the API logs (ADR-015 § 4).
OWNER_EMAIL="owner@acceptance.test"
OWNER_PASSWORD="acceptance-owner-password"
SESSION_COOKIE="__Host-platform-console"
# A setup token set in the configuration (#318): accepted next to the logged one, never logged.
CONFIGURED_SETUP_TOKEN="acceptance-configured-setup-token-0123456789"
INSTANCE_ID="ins_acceptance"
# Runtime hardening an operator applies (ADR-011 § 13, #97): read-only root filesystem, no Linux
# capability, no privilege escalation, CPU, memory and PID limits. Every process runs under it.
HARDENING=(--read-only --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=256 --memory=512m --cpus=1)

cleanup() {
  docker rm -f "$RUN-db" "$RUN-api" "$RUN-worker" > /dev/null 2>&1 || true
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
INSTANCE_ID=$INSTANCE_ID
AUTH_SECRET=acceptance-auth-secret-0123456789abcdef0123
SETUP_TOKEN=$CONFIGURED_SETUP_TOKEN
LOG_LEVEL=warn
ENV

echo "2. api and worker as the non-superuser application role"
docker run -d --name "$RUN-api" "${HARDENING[@]}" --network "$NETWORK" -p "127.0.0.1:$PORT:3000" \
  --env-file "$ENV_FILE" "$IMAGE" > /dev/null
docker run -d --name "$RUN-worker" "${HARDENING[@]}" --network "$NETWORK" --env-file "$ENV_FILE" \
  -e PORT=3000 "$IMAGE" node apps/worker/dist/main.js > /dev/null
# Up to 60 s: under the hardening's CPU limit a loaded host starts the API slowly.
ready=""
for _ in $(seq 1 120); do
  if curl -sf "http://127.0.0.1:$PORT/health/ready" > /dev/null; then ready=yes; break; fi
  sleep 0.5
done
[ -n "$ready" ] || fail "api not ready"

echo "3. first run: the setup token from the logs creates the owner, whose session reads the database"
api_logs="$(docker logs "$RUN-api" 2>&1)"
setup_token="$(grep -m1 -oE '/console/setup#[A-Za-z0-9_-]+' <<<"$api_logs" | cut -d'#' -f2 || true)"
[ -n "$setup_token" ] || fail "no setup token in the api logs"
grep -q 'SETUP_TOKEN is accepted too' <<<"$api_logs" || fail "the configured setup token is not announced"
if grep -qF "$CONFIGURED_SETUP_TOKEN" <<<"$api_logs"; then fail "the configured setup token is logged"; fi
setup_headers="$(mktemp)"
setup_body="$(curl -s -D "$setup_headers" -H 'content-type: application/json' \
  -d "{\"token\":\"$setup_token\",\"email\":\"$OWNER_EMAIL\",\"name\":\"Owner\",\"password\":\"$OWNER_PASSWORD\"}" \
  "http://127.0.0.1:$PORT/v1/admin/setup")"
session="$(grep -m1 -i "^set-cookie: $SESSION_COOKIE=" "$setup_headers" | sed -E "s/^[^=]*=([^;]*).*/\1/" || true)"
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
status="$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' \
  -d "{\"token\":\"$CONFIGURED_SETUP_TOKEN\",\"email\":\"again@acceptance.test\",\"name\":\"Again\",\"password\":\"$OWNER_PASSWORD\"}" \
  "http://127.0.0.1:$PORT/v1/admin/setup")"
[ "$status" = 409 ] || fail "the configured setup token answered $status once the owner exists"
status="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Cookie: $SESSION_COOKIE=$session" \
  -H 'content-type: application/json' -d '{"code":"ACCEPTANCE"}' \
  "http://127.0.0.1:$PORT/v1/admin/early-access/profiles")"
[ "$status" = 403 ] || fail "a change without the CSRF token answered $status"
status="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Cookie: $SESSION_COOKIE=$session" \
  -H "x-csrf-token: $csrf_token" -H 'content-type: application/json' -d '{"code":"ACCEPTANCE"}' \
  "http://127.0.0.1:$PORT/v1/admin/early-access/profiles")"
[ "$status" = 201 ] || fail "a change with the CSRF token answered $status"

echo "3c. the image accepts no admin token: a JWT bearer on the admin API answers 401 (#562)"
b64url() { printf '%s' "$1" | base64 | tr '+/' '-_' | tr -d '=\n'; }
jwt="$(b64url '{"alg":"ES256","typ":"at+jwt"}').$(b64url '{"sub":"usr_1"}').$(b64url signature)"
status="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $jwt" \
  "http://127.0.0.1:$PORT/v1/admin/api-keys")"
[ "$status" = 401 ] || fail "a JWT bearer on the admin API answered $status"

echo "3d. the api serves the admin console, and nothing else under the API's paths"
root="$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "http://127.0.0.1:$PORT/")"
[ "$root" = "302 http://127.0.0.1:$PORT/console/" ] || fail "root answered $root"
page="$(curl -sf "http://127.0.0.1:$PORT/console/customers")" || fail "console page not served"
# No pipe into an early-exiting reader (grep -q, head): under pipefail, the writer's SIGPIPE
# would fail the check at random (#334).
grep -q '<div id="root"' <<<"$page" || fail "console page is not the console"
asset="$(grep -m1 -oE '/console/assets/[A-Za-z0-9._-]+\.js' <<<"$page" || true)"
[ -n "$asset" ] || fail "console page names no asset"
headers="$(curl -sf -D - -o /dev/null "http://127.0.0.1:$PORT$asset")" || fail "console asset $asset not served"
grep -qi '^cache-control: public, max-age=31536000, immutable' <<<"$headers" \
  || fail "console asset $asset not served immutable"
status="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/v1/console")"
[ "$status" = 401 ] || [ "$status" = 404 ] || fail "an API path answered $status"
docker exec "$RUN-api" sh -c 'test ! -e apps/console/app && test ! -e apps/console/node_modules && test ! -e apps/console/.output/server' \
  || fail "console sources, dependencies or server bundle in the image"

echo "4. the worker stays up, and serves its readiness on PORT (#316)"
sleep 3
[ "$(docker inspect -f '{{.State.Running}}' "$RUN-worker")" = true ] || fail "worker stopped"
docker exec "$RUN-worker" node -e "fetch('http://127.0.0.1:3000/health/ready').then((r) => process.exit(r.status === 200 ? 0 : 1), () => process.exit(1))" \
  || fail "worker not ready"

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
  if docker run --rm "${HARDENING[@]}" --network "$NETWORK" --env-file "$ENV_FILE" -e INSTANCE_ID=ins_other \
    "$IMAGE" $command > /dev/null 2>&1; then
    fail "$command started with another INSTANCE_ID"
  fi
done

echo "platform image accepted"
