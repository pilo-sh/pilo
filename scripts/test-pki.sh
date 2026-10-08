#!/usr/bin/env bash
# Test-only PKI (#99): throwaway CAs and leaf certificates for TLS tests and image acceptances,
# generated on the fly, valid one day. Never part of an image: real workload material comes from
# Pilo Control.
#
#   test-pki.sh ca   DIR CA                    → DIR/CA.ca.pem, DIR/CA.ca.key
#   test-pki.sh leaf DIR CA NAME IDENTITY      → DIR/NAME.pem, DIR/NAME.key
#
# IDENTITY becomes the leaf's URI subject alternative name ("-" for none). Leaves also carry
# DNS:localhost and IP:127.0.0.1 so that standard clients (curl) can reach a test server.
set -euo pipefail

command="$1"
dir="$2"
ca="$3"
mkdir -p "$dir"
config="$(mktemp)"
trap 'rm -f "$config" "$dir"/*.csr' EXIT

serial() { printf '0x%s' "$(openssl rand -hex 12)"; }
ec_key() { openssl ecparam -name prime256v1 -genkey -noout -out "$1" 2> /dev/null; }

case "$command" in
  ca)
    ec_key "$dir/$ca.ca.key"
    cat > "$config" <<CONFIG
[req]
distinguished_name = dn
[dn]
[ca_ext]
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
CONFIG
    openssl req -new -x509 -key "$dir/$ca.ca.key" -out "$dir/$ca.ca.pem" -days 1 -sha256 \
      -subj "/CN=$ca" -set_serial "$(serial)" -config "$config" -extensions ca_ext
    ;;
  leaf)
    name="$4"
    identity="$5"
    ec_key "$dir/$name.key"
    {
      printf '[req]\ndistinguished_name = dn\n[dn]\n[leaf_ext]\n'
      printf 'basicConstraints = critical, CA:FALSE\nkeyUsage = critical, digitalSignature\n'
      printf 'extendedKeyUsage = serverAuth, clientAuth\nsubjectAltName = @alt\n[alt]\n'
      printf 'DNS.1 = localhost\nIP.1 = 127.0.0.1\n'
      if [ "$identity" != "-" ]; then printf 'URI.1 = %s\n' "$identity"; fi
    } > "$config"
    openssl req -new -key "$dir/$name.key" -out "$dir/$name.csr" -subj "/CN=$name" -config "$config"
    openssl x509 -req -in "$dir/$name.csr" -CA "$dir/$ca.ca.pem" -CAkey "$dir/$ca.ca.key" \
      -set_serial "$(serial)" -days 1 -sha256 -out "$dir/$name.pem" \
      -extfile "$config" -extensions leaf_ext 2> /dev/null
    ;;
  *)
    echo "usage: test-pki.sh ca DIR CA | test-pki.sh leaf DIR CA NAME IDENTITY" >&2
    exit 2
    ;;
esac
# Readable by a container's non-root user when mounted read-only (test material only).
chmod 0644 "$dir"/*.pem "$dir"/*.key
