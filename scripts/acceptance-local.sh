#!/usr/bin/env bash
# Local acceptance environment for the signaling control plane. Synthetic data only.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE="${ROOT}/.artifacts/acceptance"
ENV_FILE="${STATE}/acceptance.env"
VITE_PID="${STATE}/vite.pid"
MARKER="${STATE}/.created-by-acceptance-local"

fail() { printf 'acceptance: %s\n' "$1" >&2; exit 1; }

compose() {
  docker compose --env-file "${ENV_FILE}" -f "${ROOT}/backend/compose.acceptance.yaml" "$@"
}

vite_running() {
  [[ -f "${VITE_PID}" ]] && ps -p "$(cat "${VITE_PID}")" -o command= 2>/dev/null | grep -q vite
}

create_secrets() {
  [[ -f "${ENV_FILE}" ]] && return
  (
    umask 077
    {
      printf 'APP_KEY=base64:%s\n' "$(openssl rand -base64 32)"
      printf 'SIGNALING_HASH_KEY=%s\n' "$(openssl rand -hex 32)"
      printf 'SIGNALING_TEST_PRINCIPAL_KEY=%s\n' "$(openssl rand -hex 32)"
      printf 'DB_PASSWORD=%s\n' "$(openssl rand -hex 16)"
      printf 'DB_ROOT_PASSWORD=%s\n' "$(openssl rand -hex 16)"
    } > "${ENV_FILE}"
  )
}

create_certificate() {
  [[ -f "${STATE}/tls/server.pem" ]] && return
  mkdir -p "${STATE}/tls" "${STATE}/ca"
  (
    umask 077
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 14 \
      -subj '/CN=RavenGate local acceptance CA' \
      -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign' \
      -addext 'subjectKeyIdentifier=hash' \
      -keyout "${STATE}/ca/ca.key" -out "${STATE}/ca.pem"
    openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj '/CN=localhost' \
      -keyout "${STATE}/tls/server.key" -out "${STATE}/ca/server.csr"
    printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n' \
      > "${STATE}/ca/server.ext"
    openssl x509 -req -days 14 -in "${STATE}/ca/server.csr" -CA "${STATE}/ca.pem" \
      -CAkey "${STATE}/ca/ca.key" -CAcreateserial -extfile "${STATE}/ca/server.ext" \
      -out "${STATE}/tls/server.pem"
  ) 2>/dev/null || fail 'could not create the test certificate'
}

start_vite() {
  vite_running && return
  [[ -d "${ROOT}/frontend/node_modules" ]] || fail 'run "npm ci" in frontend/ first'
  (
    cd "${ROOT}/frontend"
    SIGNALING_TEST_PAGE=1 nohup node node_modules/vite/bin/vite.js dev \
      --host 127.0.0.1 --port 5173 --strictPort > "${STATE}/vite.log" 2>&1 &
    printf '%s' "$!" > "${VITE_PID}"
  )
}

wait_for() {
  local tries=0
  until curl --silent --fail --output /dev/null --max-time 5 --cacert "${STATE}/ca.pem" "$1"; do
    tries=$((tries + 1))
    if [[ "${tries}" -ge 40 ]] || compose ps --all --format '{{.State}}' | grep -q exited; then
      compose ps --all --format '{{.Service}}: {{.Status}}' >&2
      fail "no answer from $1"
    fi
    sleep 0.5
  done
}

up() {
  mkdir -p "${STATE}"
  touch "${MARKER}"
  create_secrets
  create_certificate
  compose up --detach --build
  start_vite
  wait_for https://localhost:8443/up
  wait_for https://localhost:8443/
  printf 'Ready: https://localhost:8443\nFor links to the test page, run: scripts/acceptance-local.sh principals\n'
}

down() {
  [[ -f "${MARKER}" ]] || fail 'nothing to stop: this environment was not created by this script'
  if vite_running; then kill "$(cat "${VITE_PID}")"; fi
  if [[ -f "${ENV_FILE}" ]]; then
    compose --profile test down --volumes --remove-orphans
  fi
  rm -rf "${STATE}/tls" "${STATE}/ca" "${STATE}/playwright"
  rm -f "${STATE}/ca.pem" "${STATE}/ca.srl" "${ENV_FILE}" "${VITE_PID}" "${STATE}/vite.log" "${MARKER}"
  printf 'Stopped and removed the acceptance environment.\n'
}

require_up() {
  [[ -f "${ENV_FILE}" ]] || fail 'run "scripts/acceptance-local.sh up" first'
  wait_for https://localhost:8443/up
}

# Runs PHPUnit on MariaDB. A skipped test counts as a failure here.
php_tests() {
  compose --profile test build --quiet test
  compose --profile test run --rm test vendor/bin/phpunit --fail-on-skipped --fail-on-incomplete "$@"
}

browser_tests() {
  (cd "${ROOT}/frontend" && npx playwright test "$@")
}

run_test() {
  local present=() file
  local -a php=() browser=()
  case "${1:-}" in
    exchange)
      php=(Feature/Signaling/ExchangeTest Feature/Signaling/ApprovalTest Concurrency/Signaling/ApprovalRaceTest)
      browser=(exchange) ;;
    continuity)
      php=(Feature/Signaling/ResumeTest Feature/Signaling/PresenceTest Feature/Signaling/RetentionTest
        Feature/Signaling/RecoveryAttemptTest Feature/Signaling/SteppingBackTest
        Concurrency/Signaling/SteppingBackRaceTest Concurrency/Signaling/ConnectionRaceTest Concurrency/Signaling/DuplicateRaceTest)
      browser=(continuity) ;;
    validation)
      php=(Feature/Signaling/EnvelopeRefusalTest Feature/Signaling/SizeBoundaryTest Feature/Signaling/IsolationTest
        Feature/Signaling/ContractTest) ;;
    limits)
      php=(Feature/Signaling/QuotaTest Feature/Signaling/JoinThrottleTest Feature/Signaling/ShareLockTest
        Concurrency/Signaling/LimitRaceTest) ;;
    operations)
      php=(Feature/Signaling/HealthCountsTest Feature/Signaling/MigrationRehearsalTest Concurrency/Signaling/CapacityTest) ;;
    all)
      require_up
      php_tests --testsuite Unit,Feature,Concurrency
      browser_tests
      return ;;
    *) fail 'usage: test exchange|continuity|validation|limits|operations|all' ;;
  esac

  for file in "${php[@]}"; do
    [[ -f "${ROOT}/backend/tests/${file}.php" ]] || { printf '%s: not available yet\n' "$1"; exit 3; }
    present+=("${file##*/}")
  done
  for file in ${browser[@]+"${browser[@]}"}; do
    [[ -f "${ROOT}/frontend/e2e/${file}.spec.ts" ]] || { printf '%s: not available yet\n' "$1"; exit 3; }
  done

  require_up
  php_tests --testsuite Unit,Feature,Concurrency --filter "\\\\($(IFS='|'; printf '%s' "${present[*]}"))::"
  if [[ "$1" == operations ]]; then
    python3 -I "${ROOT}/scripts/check-signaling-logs.py"
    python3 -I "${ROOT}/scripts/check-signaling-restart.py"
  fi
  if [[ ${#browser[@]} -gt 0 ]]; then browser_tests "${browser[@]}"; fi
}

run_load() {
  require_up
  python3 "${ROOT}/scripts/signaling-load.py" "$@"
}

# Uses the real browser client, so it checks what a user's page would apply.
run_soak() {
  require_up
  (cd "${ROOT}/frontend" && SIGNALING_SOAK_MINUTES="${1:-15}" npx playwright test soak --project chrome)
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  test) shift; run_test "$@" ;;
  principals) shift; [[ -f "${ENV_FILE}" ]] || fail 'run "up" first'; python3 "${ROOT}/scripts/signaling_principals.py" "$@" ;;
  # Lets a test report completion. Real transfers arrive in Phases 003 and 004.
  open-gate) compose exec -T app php artisan signal:test-transfer "${2:?share}" ;;
  load) shift; run_load "$@" ;;
  soak) shift; run_soak "$@" ;;
  *) fail 'usage: up | down | principals [poll] | test <group> | soak [minutes] | load [--trial] [--only stream|poll|overload-stream|overload-poll|overload|stepped-back]' ;;
esac
