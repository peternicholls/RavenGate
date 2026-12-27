#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="${1:-}"
if [[ -n "${MODE}" && "${MODE}" != --online ]]; then
  printf 'Usage: %s [--online]\n' "$0" >&2
  exit 1
fi
[[ -f "${ROOT}/backend/.env" ]] || { printf 'Create backend/.env from deploy/hosted/.env.example first.\n' >&2; exit 1; }
[[ -f "${ROOT}/backend/vendor/autoload.php" ]] || { printf 'Install production Composer dependencies first.\n' >&2; exit 1; }
[[ -f "${ROOT}/frontend/build/200.html" ]] || { printf 'The static website is missing.\n' >&2; exit 1; }
for extension in pdo pdo_mysql ctype dom fileinfo filter hash iconv json libxml mbstring openssl pcre session tokenizer; do
  php -r 'exit(extension_loaded($argv[1]) ? 0 : 1);' "${extension}" \
    || { printf 'Missing PHP extension: %s\n' "${extension}" >&2; exit 1; }
done
php "${ROOT}/deploy/hosted/check-config.php"
(
  cd "${ROOT}/backend"
  php artisan signal:check
  php "${ROOT}/deploy/hosted/check-config.php" --schema
  php artisan beta:prune --help >/dev/null
)
if [[ "${MODE}" == --online ]]; then
  php "${ROOT}/deploy/hosted/check-config.php" --issuer
  URL="$(php "${ROOT}/deploy/hosted/check-config.php" --url)"
  check_response() {
    local path="$1" kind="$2" accept="$3"
    curl --disable --proto '=https' --tlsv1.2 --fail --silent --show-error --max-time 15 \
      --max-filesize 2097152 --header "Accept: ${accept}" --write-out '\n%{http_code}' "${URL}${path}" |
      php -r '
        $response = stream_get_contents(STDIN);
        $split = strrpos($response, "\n");
        if ($split === false || substr($response, $split + 1) !== "200") exit(1);
        $body = substr($response, 0, $split);
        $kind = $argv[1];
        if ($kind === "home") exit(str_contains($body, "<title>RavenGate") && str_contains($body, "Send files") ? 0 : 1);
        $json = json_decode($body, true);
        if ($kind === "health") exit(is_array($json) && ($json["status"] ?? null) === "up" ? 0 : 1);
        exit(is_array($json) && array_key_exists("user", $json) && $json["user"] === null
          && is_string($json["csrf"] ?? null) && is_array($json["providers"] ?? null)
          && array_diff(["email", "apple", "google"], $json["providers"]) === []
          && ($json["registration"] ?? false) === true ? 0 : 1);
      ' "${kind}" || { printf 'Unexpected HTTPS response for %s.\n' "${path}" >&2; return 1; }
  }
  check_response / home text/html
  check_response /up health application/json
  check_response /api/session session application/json
  printf 'Hosted website, health and anonymous session responses verified.\n'
fi
