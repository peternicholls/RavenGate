#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ $# -ne 1 || ! -f "$1" ]]; then
  printf 'Usage: %s path/to/ravengate-local-ci.tar.gz\n' "$0" >&2
  exit 2
fi
exec python3 "${ROOT}/scripts/rehearse-beta-package.py" "$1"
