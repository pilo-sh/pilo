#!/usr/bin/env bash
# Vulnerability and secret scan of an image (docs/DEPLOY.md → Supply chain, #69), the same in CI and
# in the release workflows, before anything is published.
# Blocking: any CRITICAL or HIGH vulnerability with a fix available (system packages and Node
# dependencies), and any secret found in the image. Reported, not blocking: unfixed vulnerabilities
# and lower severities. Exceptions live in .trivyignore.yaml, each with a statement and an expiry.
# Usage: scripts/image-scan.sh <image>
set -euo pipefail

IMAGE="${1:?usage: scripts/image-scan.sh <image>}"
TRIVY="aquasec/trivy@sha256:af6acf9a6b85dfe389a1941505c0ce9efef52a4719635e1a962f022a3d855daa" # 0.75.0
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

trivy() {
  docker run --rm \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "${TRIVY_CACHE:-trivy-cache}:/root/.cache" \
    -v "$ROOT/.trivyignore.yaml:/trivyignore.yaml:ro" \
    "$TRIVY" image --quiet --skip-version-check --timeout 15m \
    --ignorefile /trivyignore.yaml "$@" "$IMAGE"
}

echo "Report (all severities, not blocking)"
trivy --scanners vuln --format table --exit-code 0

echo "Blocking: CRITICAL and HIGH with a fix, and secrets"
trivy --scanners vuln,secret --severity CRITICAL,HIGH --ignore-unfixed --format table --exit-code 1
echo "$IMAGE: no blocking finding"
