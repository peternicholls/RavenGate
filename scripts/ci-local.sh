#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ARTIFACT_DIR="${ROOT}/.artifacts/local-ci"
ARCHIVE="${ARTIFACT_DIR}/ravengate-local-ci.tar.gz"
mkdir -p "${ARTIFACT_DIR}"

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
    "${ROOT}/specs/003-beta-launch/contracts/endpoints.json"
)

if grep -rqE 'RAVENGATE-SIGNALING-TEST-PAGE|Signaling test page|dev/signaling' "${ROOT}/frontend/.svelte-kit/output"; then
  fail 'the signaling test page is in the production build'
fi

python3 -m unittest discover -s "${ROOT}/scripts/tests"
python3 "${ROOT}/scripts/beta_package.py" build
python3 "${ROOT}/scripts/beta_package.py" verify "${ARCHIVE}"
python3 "${ROOT}/scripts/verify-beta-site.py" "${ARCHIVE}"
printf '\nPASS: local checks and installable package verified: %s\n' "${ARCHIVE#${ROOT}/}"
