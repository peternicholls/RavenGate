#!/usr/bin/env bash
# Double-click this file on macOS for two isolated Chrome windows on the local beta.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:${HOME}/.docker/bin:${PATH}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT}"
case "${1:-}" in
  ""|--check|--signed-out) ;;
  *) printf 'Usage: %s [--check|--signed-out]\n' "$0" >&2; exit 2 ;;
esac
if [[ ! -d frontend/node_modules/playwright || ! -f frontend/build/app.html ]]; then
  (cd frontend && npm ci && npm run build)
fi
if ! scripts/beta-local.sh verify >/dev/null 2>&1; then
  printf 'Starting the private local service. Docker Desktop must be running.\n'
  scripts/beta-local.sh up
fi
exec node scripts/beta-trial.mjs "${1:-}"
