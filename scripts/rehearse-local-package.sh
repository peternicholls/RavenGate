#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $# -ne 1 || ! -f "$1" ]]; then
  printf 'usage: %s path/to/ravengate-local-ci.tar.gz\n' "$0" >&2
  exit 2
fi

ARCHIVE="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
tar -tzf "$ARCHIVE" >/dev/null || { echo 'reject: invalid archive'; exit 1; }
REHEARSAL_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ravengate-package.XXXXXX")"
LIVE="${REHEARSAL_DIR}/live"
BACKUP="${REHEARSAL_DIR}/previous-known-good"
STAGED="${REHEARSAL_DIR}/staged"
CORRUPT="${REHEARSAL_DIR}/truncated.tar.gz"

mkdir -p "$LIVE" "$STAGED"
printf 'previous-known-good\n' > "${LIVE}/sentinel"
cp -R "$LIVE" "$BACKUP"

python3 - "$ARCHIVE" "$CORRUPT" <<'PY'
from pathlib import Path
import sys
source, target = map(Path, sys.argv[1:])
target.write_bytes(source.read_bytes()[:-40])
PY

if tar -tzf "$CORRUPT" >/dev/null 2>&1; then
  echo 'fail: truncated archive passed validation' >&2
  exit 1
fi
[[ "$(cat "${LIVE}/sentinel")" == 'previous-known-good' ]] || { echo 'fail: live contents changed on rejection' >&2; exit 1; }

tar -xzf "$ARCHIVE" -C "$STAGED"
mv "$LIVE" "${REHEARSAL_DIR}/before-promotion"
mv "$STAGED" "$LIVE"
[[ -f "${LIVE}/backend/artisan" ]] || { echo 'fail: promoted bundle incomplete' >&2; exit 1; }
mv "$LIVE" "${REHEARSAL_DIR}/promoted"
mv "$BACKUP" "$LIVE"
[[ "$(cat "${LIVE}/sentinel")" == 'previous-known-good' ]] || { echo 'fail: rollback did not restore previous package' >&2; exit 1; }

printf 'PASS: valid archive promoted; truncated archive rejected before promotion; previous package restored\n'
printf 'Disposable rehearsal: %s\n' "$REHEARSAL_DIR"
