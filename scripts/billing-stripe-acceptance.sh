#!/usr/bin/env bash
# Acceptance of a `billing-stripe` image (docs/DEPLOY.md → Acceptance): the adapter contract
# Control and Platform rely on, without a Stripe account. Usage: scripts/billing-stripe-acceptance.sh <image>
set -euo pipefail

IMAGE="${1:?usage: scripts/billing-stripe-acceptance.sh <image>}"
RUN="billing-stripe-acceptance-$$"
PORT="${ACCEPTANCE_ADAPTER_PORT:-3298}"
TLS_PORT="${ACCEPTANCE_ADAPTER_TLS_PORT:-3297}"
SECRET="acceptance-stripe-adapter-secret-0123456789"
BASE="http://127.0.0.1:$PORT"
TLS_BASE="https://127.0.0.1:$TLS_PORT"
# Runtime hardening Control applies (ADR-011 § 13, #97): read-only root filesystem, no Linux
# capability, no privilege escalation, CPU, memory and PID limits.
HARDENING=(--read-only --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=128 --memory=256m --cpus=0.5)
# Opaque identities, in a form every TLS stack parses (LibreSSL refuses URIs without authority).
PLATFORM_IDENTITY="acceptance://ins_acceptance/platform"
ADAPTER_IDENTITY="acceptance://ins_acceptance/billing-stripe"
# Test-only PKI (scripts/test-pki.sh), mounted read-only like Control's material would be.
PKI="$(mktemp -d)"
chmod 0755 "$PKI"
"$(dirname "$0")/test-pki.sh" ca "$PKI" instance
"$(dirname "$0")/test-pki.sh" ca "$PKI" elsewhere
"$(dirname "$0")/test-pki.sh" leaf "$PKI" instance adapter "$ADAPTER_IDENTITY"
"$(dirname "$0")/test-pki.sh" leaf "$PKI" instance platform "$PLATFORM_IDENTITY"
"$(dirname "$0")/test-pki.sh" leaf "$PKI" instance stranger "acceptance://ins_other/platform"
"$(dirname "$0")/test-pki.sh" leaf "$PKI" elsewhere impostor "$PLATFORM_IDENTITY"
MTLS=(-v "$PKI:/run/workload:ro" -e SECURITY_MODE=mtls
  -e WORKLOAD_TLS_CERT_FILE=/run/workload/adapter.pem -e WORKLOAD_TLS_KEY_FILE=/run/workload/adapter.key
  -e WORKLOAD_TLS_TRUST_FILE=/run/workload/instance.ca.pem -e PEER_IDENTITY="$PLATFORM_IDENTITY")

cleanup() {
  docker rm -f "$RUN" "$RUN-mtls" > /dev/null 2>&1 || true
  rm -rf "$PKI"
}
trap cleanup EXIT
fail() {
  echo "FAIL: $*" >&2
  docker logs "$RUN" 2>&1 | tail -20 >&2 || true
  docker logs "$RUN-mtls" 2>&1 | tail -20 >&2 || true
  exit 1
}
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
# A call over mTLS as the client NAME of the test PKI.
as_client() {
  local name="$1"
  shift
  curl -s --cacert "$PKI/instance.ca.pem" --cert "$PKI/$name.pem" --key "$PKI/$name.key" \
    -H 'x-billing-provider-protocol: v1' "$@"
}
# The serial of the certificate the adapter presents now (s_client exits non-zero once the server
# closes the idle connection).
server_serial() {
  {
    openssl s_client -connect "127.0.0.1:$TLS_PORT" -CAfile "$PKI/instance.ca.pem" \
      -cert "$PKI/platform.pem" -key "$PKI/platform.key" < /dev/null 2> /dev/null || true
  } | openssl x509 -noout -serial
}

echo "1. contains the adapter only: no Platform code"
docker run --rm "$IMAGE" sh -c 'test ! -e apps/api && test ! -e apps/worker && test ! -e libs/domains' \
  || fail "Platform code in the adapter image"

echo "1b. no package manager in the image (#69)"
docker run --rm --entrypoint sh "$IMAGE" -c 'test ! -e /usr/local/lib/node_modules/npm && ! command -v npm > /dev/null' \
  || fail "a package manager in the adapter image"

echo "2. refuses to start without an explicit, complete security mode (#99)"
refused() { ! docker run --rm "${HARDENING[@]}" "$@" "$IMAGE" > /dev/null 2>&1; }
refused || fail "started without SECURITY_MODE"
refused -e BILLING_ADAPTER_SECRET="$SECRET" || fail "inferred shared-secret from a secret"
refused -e SECURITY_MODE=shared-secret || fail "started without BILLING_ADAPTER_SECRET"
refused -e SECURITY_MODE=shared-secret -e BILLING_ADAPTER_SECRET="$SECRET" \
  -e WORKLOAD_TLS_CERT_FILE=/run/workload/adapter.pem || fail "shared-secret accepted mtls material"
refused "${MTLS[@]}" -e BILLING_ADAPTER_SECRET="$SECRET" || fail "mtls accepted a shared secret"
refused "${MTLS[@]}" -e PEER_IDENTITY= || fail "mtls started without a peer identity"
refused "${MTLS[@]}" -e WORKLOAD_TLS_KEY_FILE=/run/workload/absent.key \
  || fail "mtls started without its key"
refused "${MTLS[@]}" -e WORKLOAD_TLS_KEY_FILE=/run/workload/platform.key \
  || fail "mtls started with another certificate's key"

echo "3. starts in shared-secret mode and reports liveness"
docker run -d --name "$RUN" "${HARDENING[@]}" -p "127.0.0.1:$PORT:8080" -e SECURITY_MODE=shared-secret \
  -e BILLING_ADAPTER_SECRET="$SECRET" "$IMAGE" > /dev/null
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

echo "8. mtls mode: only the expected workload identity is served, with no secret (#99)"
docker run -d --name "$RUN-mtls" "${HARDENING[@]}" -p "127.0.0.1:$TLS_PORT:8080" "${MTLS[@]}" "$IMAGE" > /dev/null
described=""
for _ in $(seq 1 40); do
  described="$(as_client platform "$TLS_BASE/v1/describe" || true)"
  if echo "$described" | grep -q '"provider":"stripe"'; then break; fi
  sleep 0.5
done
echo "$described" | grep -q '"protocolVersion":"v1"' || fail "describe over mTLS: $described"
[ "$(status -X POST --cacert "$PKI/instance.ca.pem" --cert "$PKI/platform.pem" --key "$PKI/platform.key" \
  -H 'x-billing-provider-protocol: v1' -H 'content-type: application/json' -d '{}' \
  "$TLS_BASE/v1/operations/verifyCredentials")" = 400 ] || fail "an invalid request accepted over mTLS"
for refusal in "no client certificate" "a bearer secret" "another identity" "another CA" "plain HTTP"; do
  case "$refusal" in
    "no client certificate") code="$(status --cacert "$PKI/instance.ca.pem" "$TLS_BASE/health/live" || true)" ;;
    "a bearer secret") code="$(status --cacert "$PKI/instance.ca.pem" -H "authorization: Bearer $SECRET" \
      -H 'x-billing-provider-protocol: v1' "$TLS_BASE/v1/describe" || true)" ;;
    "another identity") code="$(as_client stranger -o /dev/null -w '%{http_code}' "$TLS_BASE/v1/describe" || true)" ;;
    "another CA") code="$(as_client impostor -o /dev/null -w '%{http_code}' "$TLS_BASE/v1/describe" || true)" ;;
    "plain HTTP") code="$(status "http://127.0.0.1:$TLS_PORT/health/live" || true)" ;;
  esac
  [ "$code" = 000 ] || fail "served a connection with $refusal ($code)"
done

echo "9. mtls mode: a rotated certificate is served without a restart"
before="$(server_serial)"
"$(dirname "$0")/test-pki.sh" leaf "$PKI" instance adapter "$ADAPTER_IDENTITY"
rotated="$(openssl x509 -in "$PKI/adapter.pem" -noout -serial)"
[ "$before" != "$rotated" ] || fail "the test certificate did not change"
for _ in $(seq 1 30); do
  if [ "$(server_serial)" = "$rotated" ]; then break; fi
  sleep 2
done
[ "$(server_serial)" = "$rotated" ] || fail "the rotated certificate is not served"
[ "$(docker inspect -f '{{.RestartCount}} {{.State.Running}}' "$RUN-mtls")" = "0 true" ] \
  || fail "restarted to rotate"
as_client platform "$TLS_BASE/v1/describe" | grep -q '"provider":"stripe"' || fail "describe after rotation"

echo "billing-stripe image accepted"
