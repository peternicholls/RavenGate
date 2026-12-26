#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ARTIFACT_DIR="${ROOT}/.artifacts/local-ci"
STAGE_DIR="${ARTIFACT_DIR}/stage"
ARCHIVE="${ARTIFACT_DIR}/ravengate-local-ci.tar.gz"
mkdir -p "${ARTIFACT_DIR}"
rm -f "${ARCHIVE}"
trap 'rm -rf "${STAGE_DIR}"' EXIT

fail() {
  printf 'local-ci: %s\n' "$1" >&2
  exit 1
}

# Do not let a local validation run inherit common deployment/package credentials.
while IFS='=' read -r name _; do
  case "$name" in
    AWS_*|AZURE_*|CLOUDSDK_*|GOOGLE_APPLICATION_CREDENTIALS|GH_TOKEN|GITHUB_TOKEN|COMPOSER_AUTH|NPM_TOKEN|NODE_AUTH_TOKEN|DEPLOY_*|KUBECONFIG)
      fail "credential-bearing environment variable is set: ${name}"
      ;;
  esac
done < <(env)

for path in frontend/package-lock.json backend/composer.lock; do
  [[ -f "${ROOT}/${path}" ]] || fail "required lockfile missing: ${path}"
done

if curl --silent --output /dev/null --max-time 2 http://127.0.0.1:5173/; then
  fail 'port 5173 is in use; run scripts/acceptance-local.sh down first, because npm ci replaces the packages it uses'
fi

printf '\n== Frontend: locked install, checks, tests, build ==\n'
(
  cd "${ROOT}/frontend"
  npm ci
  npm run check
  npm run test:unit -- --run
  npm run build
)

printf '\n== Backend: locked install and tests ==\n'
(
  cd "${ROOT}/backend"
  composer install --no-interaction --prefer-dist --no-progress
  php artisan test
  php artisan route:list --json | python3 -c 'import json,sys; key=lambda r:(r["uri"],r.get("methods") or r["method"]); got=sorted(map(key,json.load(sys.stdin))); want=sorted(map(key,json.load(open(sys.argv[1]))["endpoints"])); sys.exit(f"routes differ from the approved list: {got}" if got != want else 0)' \
    "${ROOT}/specs/002-signaling-control-plane/contracts/endpoints.json"
)

if grep -rqE 'RAVENGATE-SIGNALING-TEST-PAGE|Signaling test page|dev/signaling' "${ROOT}/frontend/.svelte-kit/output"; then
  fail 'the signaling test page is in the production build'
fi

rm -rf "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/frontend" "${STAGE_DIR}/backend"
cp -R "${ROOT}/shared" "${STAGE_DIR}/shared"
cp -R "${ROOT}/frontend/.svelte-kit/output" "${STAGE_DIR}/frontend/output"
cp -R "${ROOT}/frontend/static" "${STAGE_DIR}/frontend/static"
cp -R "${ROOT}/backend/app" "${ROOT}/backend/bootstrap" "${ROOT}/backend/config" \
  "${ROOT}/backend/database/migrations" "${ROOT}/backend/public" \
  "${ROOT}/backend/resources" "${ROOT}/backend/routes" "${STAGE_DIR}/backend/"
cp "${ROOT}/backend/artisan" "${ROOT}/backend/composer.json" "${ROOT}/backend/composer.lock" \
  "${STAGE_DIR}/backend/"

if find "${STAGE_DIR}" -type f \( -name '.env' -o -name '.env.*' -o -name 'auth.json' -o -name '*.pem' -o -name '*.key' \) -print -quit | grep -q .; then
  fail 'sensitive file found in staged artifact'
fi

if rg -n --hidden --glob '!*.map' \
  '(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9_]{20,}|sk_live_[A-Za-z0-9]{16,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)' \
  "${STAGE_DIR}"; then
  fail 'credential-like content found in staged artifact'
fi

mkdir -p "${ARTIFACT_DIR}"
python3 - "${STAGE_DIR}" "${ARCHIVE}" <<'PY'
import gzip
import sys
import tarfile
from pathlib import Path

stage = Path(sys.argv[1])
archive = Path(sys.argv[2])
with archive.open('wb') as raw:
    with gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode='w', format=tarfile.GNU_FORMAT) as bundle:
            for path in sorted(stage.rglob('*')):
                info = bundle.gettarinfo(str(path), arcname=path.relative_to(stage).as_posix())
                info.uid = info.gid = 0
                info.uname = info.gname = ''
                info.mtime = 0
                info.pax_headers = {}
                with path.open('rb') if path.is_file() else open('/dev/null', 'rb') as content:
                    bundle.addfile(info, content if path.is_file() else None)
PY
rm -rf "${STAGE_DIR}"
printf '\nPASS: local checks and redaction gate passed; artifact: %s\n' "${ARCHIVE#${ROOT}/}"
