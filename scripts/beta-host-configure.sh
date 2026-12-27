#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "$#" -ne 6 ]]; then
  printf 'Usage: %s HOST ROOT FPM_SOCKET TLS_CERT TLS_KEY NEW_OUTPUT_FILE\n' "$0" >&2
  exit 1
fi
exec php "${ROOT}/deploy/hosted/render-nginx.php" "$@"
