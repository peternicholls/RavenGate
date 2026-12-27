#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "${1:-}" != --apply || ( -n "${2:-}" && "${2}" != --apache ) ]]; then
  printf 'Usage: %s --apply [--apache]\n' "$0" >&2
  printf 'Configure backend/.env and back up the target database before applying migrations.\n' >&2
  exit 1
fi
[[ -f "${ROOT}/backend/.env" ]] || { printf 'Create backend/.env first.\n' >&2; exit 1; }
[[ -f "${ROOT}/frontend/build/200.html" ]] || { printf 'The static website is missing.\n' >&2; exit 1; }
mkdir -p "${ROOT}/backend/storage/app/private" "${ROOT}/backend/storage/app/public" \
  "${ROOT}/backend/storage/framework/cache/data" "${ROOT}/backend/storage/framework/sessions" \
  "${ROOT}/backend/storage/framework/views" "${ROOT}/backend/storage/logs" "${ROOT}/backend/bootstrap/cache"
if [[ ! -f "${ROOT}/backend/vendor/autoload.php" ]]; then
  (cd "${ROOT}/backend" && composer install --no-dev --no-interaction --prefer-dist --no-scripts --optimize-autoloader)
fi
php "${ROOT}/deploy/hosted/check-config.php"
if [[ "${2:-}" == --apache ]]; then
  for pair in 'apache.htaccess:.htaccess' 'front-controller.php:index.php'; do
    source="${ROOT}/deploy/hosted/${pair%%:*}"
    destination="${ROOT}/frontend/build/${pair#*:}"
    if [[ -e "${destination}" ]] && ! cmp -s "${source}" "${destination}"; then
      printf 'Refusing to overwrite %s\n' "${destination}" >&2
      exit 1
    fi
  done
fi
(
  cd "${ROOT}/backend"
  php artisan package:discover --no-interaction
  php artisan signal:check
  php artisan migrate --force --no-interaction
)
if [[ "${2:-}" == --apache ]]; then
  cp "${ROOT}/deploy/hosted/apache.htaccess" "${ROOT}/frontend/build/.htaccess"
  cp "${ROOT}/deploy/hosted/front-controller.php" "${ROOT}/frontend/build/index.php"
fi
printf 'Installation applied. Configure the web server and 15-minute prune schedule.\n'
exec "${ROOT}/scripts/beta-host-check.sh"
