#!/usr/bin/env bash
# Run the hosted Nginx template against separate synthetic services.
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export RAVENGATE_RUNTIME_MODE=hosted-rehearsal
if [[ "${1:-}" == browser ]]; then
  "${ROOT}/scripts/beta-local.sh" verify
  cd "${ROOT}/frontend"
  # Two fresh registration attempts plus the two synthetic broker sign-ins
  # exercise the real Nginx limits without removing any request protection.
  BETA_HOST_REHEARSAL=1 BETA_EMAIL_PAIR=0 npm run test:beta -- --project=chrome \
    --grep 'register and verify|verified but uninvited|public site explains|a tester can create|public fingerprint' \
    --output "${ROOT}/.artifacts/beta-host-rehearsal/browser-results"
  exit
fi
if [[ "${1:-}" == verify ]]; then
  "${ROOT}/scripts/beta-local.sh" verify
  STATE="${ROOT}/.artifacts/beta-host-rehearsal"
  compose() {
    docker compose -p ravengate-beta-host-rehearsal --env-file "${STATE}/local.env" \
      -f "${ROOT}/deploy/local/compose.yaml" -f "${ROOT}/deploy/hosted/rehearsal.compose.yaml" "$@"
  }
  compose exec -T web nginx -t
  compose exec -T app sh -c 'ln -sfn /var/www/html /tmp/rg-host-check/backend; php /tmp/rg-host-check/deploy/hosted/check-config.php --allow-local'
  compose exec -T app php /tmp/rg-host-check/deploy/hosted/check-config.php --allow-local --issuer
  compose exec -T app php /tmp/rg-host-check/deploy/hosted/check-config.php --allow-local --schema
  compose exec -T app php artisan migrate:status --no-interaction
  HEADERS="$(curl --silent --show-error --fail --head --cacert "${STATE}/tls/ca.pem" https://127.0.0.1:9543/)"
  for header in 'strict-transport-security:' 'content-security-policy:' 'referrer-policy:'; do
    if ! printf '%s\n' "${HEADERS}" | grep -qi "^${header}"; then
      printf 'Missing hosted response header: %s\n' "${header}" >&2
      exit 1
    fi
  done
  curl --silent --show-error --fail --cacert "${STATE}/tls/ca.pem" https://127.0.0.1:9543/login >/dev/null
  printf 'Hosted Nginx template, configuration, migrations and response headers verified.\n'
  exit
fi
exec "${ROOT}/scripts/beta-local.sh" "$@"
