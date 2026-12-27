#!/usr/bin/env bash
# Isolated RavenGate beta. All public ports bind to loopback.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="${RAVENGATE_RUNTIME_MODE:-local}"
case "${MODE}" in
  local)
    STATE="${ROOT}/.artifacts/beta-runtime"
    URL="https://localhost:9443"
    MAILPIT="http://127.0.0.1:8025"
    PROJECT=ravengate-beta-local
    ;;
  hosted-rehearsal)
    STATE="${ROOT}/.artifacts/beta-host-rehearsal"
    URL="https://127.0.0.1:9543"
    MAILPIT="http://127.0.0.1:8125"
    PROJECT=ravengate-beta-host-rehearsal
    ;;
  *) printf 'Unknown runtime mode.\n' >&2; exit 1 ;;
esac
ENV_FILE="${STATE}/local.env"
COMPOSE="${ROOT}/deploy/local/compose.yaml"
MARKER="${STATE}/.created-by-beta-local"

fail() { printf 'beta-local: %s\n' "$1" >&2; exit 1; }
compose() {
  if [[ "${MODE}" == hosted-rehearsal ]]; then
    docker compose -p "${PROJECT}" --env-file "${ENV_FILE}" -f "${COMPOSE}" \
      -f "${ROOT}/deploy/hosted/rehearsal.compose.yaml" "$@"
  else
    docker compose -p "${PROJECT}" --env-file "${ENV_FILE}" -f "${COMPOSE}" "$@"
  fi
}

initialize() {
  mkdir -p "${STATE}"
  chmod 700 "${STATE}"
  if [[ -e "${ENV_FILE}" && ! -f "${MARKER}" ]]; then
    fail 'existing state has no RavenGate marker'
  fi
  if [[ ! -f "${ENV_FILE}" ]]; then
    (
      umask 077
      {
        printf 'APP_KEY=base64:%s\n' "$(openssl rand -base64 32)"
        printf 'SIGNALING_HASH_KEY=%s\n' "$(openssl rand -hex 32)"
        printf 'DB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
        printf 'DB_ROOT_PASSWORD=%s\n' "$(openssl rand -hex 24)"
        printf 'OIDC_CLIENT_SECRET=%s\n' "$(openssl rand -hex 32)"
        printf 'KEYCLOAK_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)"
        printf 'LOCAL_BROKER_SECRET=%s\n' "$(openssl rand -hex 32)"
        printf 'LOCAL_SOCIAL_PASSWORD=%s\n' "$(openssl rand -hex 20)"
        printf 'LOCAL_TEST_PASSWORD=%s\n' "$(openssl rand -hex 20)"
        printf 'BETA_PUBLIC_URL=%s\n' "${URL}"
        printf 'BETA_MAILPIT_URL=%s\n' "${MAILPIT}"
        printf 'BETA_STATE=%s\n' "${STATE}"
        printf 'SITE_ROOT=%s\n' "${STATE}/site"
      } > "${ENV_FILE}"
      touch "${MARKER}"
    )
  fi
  # Only rotate the development chain inside this project's private state.
  if ! openssl x509 -checkend 86400 -noout -in "${STATE}/tls/ca.pem" >/dev/null 2>&1 ||
     ! openssl x509 -checkend 86400 -noout -in "${STATE}/tls/server.pem" >/dev/null 2>&1 ||
     ! openssl verify -x509_strict -purpose sslserver -verify_hostname localhost -CAfile "${STATE}/tls/ca.pem" "${STATE}/tls/server.pem" >/dev/null 2>&1; then
    mkdir -p "${STATE}/tls"
    (
      umask 077
      openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 30 \
        -subj '/CN=RavenGate local beta CA' -addext 'basicConstraints=critical,CA:TRUE' \
        -addext 'keyUsage=critical,keyCertSign' -addext 'subjectKeyIdentifier=hash' -keyout "${STATE}/tls/ca.key" \
        -out "${STATE}/tls/ca.pem"
      openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
        -subj '/CN=localhost' -keyout "${STATE}/tls/server.key" -out "${STATE}/tls/server.csr"
      printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n' \
        > "${STATE}/tls/server.ext"
      openssl x509 -req -days 30 -in "${STATE}/tls/server.csr" -CA "${STATE}/tls/ca.pem" \
        -CAkey "${STATE}/tls/ca.key" -CAcreateserial -extfile "${STATE}/tls/server.ext" \
        -out "${STATE}/tls/server.pem"
    ) >/dev/null 2>&1 || fail 'could not create local TLS certificate'
    openssl verify -x509_strict -purpose sslserver -verify_hostname localhost -CAfile "${STATE}/tls/ca.pem" "${STATE}/tls/server.pem" >/dev/null || fail 'local TLS verification failed'
  fi
  python3 "${ROOT}/deploy/local/render-realms.py" "${STATE}"
  mkdir -p "${STATE}/site"
}

render_hosted_proxy() {
  local temp
  temp="$(mktemp -d "${STATE}/nginx.XXXXXX")"
  "${ROOT}/scripts/beta-host-configure.sh" 127.0.0.1 /srv/ravengate 127.0.0.1:9000 \
    /etc/nginx/tls/server.pem /etc/nginx/tls/server.key "${temp}/site.conf" >/dev/null
  {
    printf 'worker_processes 1;\nerror_log /dev/stderr emerg;\npid /tmp/nginx.pid;\nevents { worker_connections 512; }\nhttp {\ninclude /etc/nginx/mime.types;\ndefault_type application/octet-stream;\nresolver 127.0.0.11 valid=10s ipv6=off;\n'
    sed -e 's/listen 80;/listen 9080;/' -e 's/listen 443 ssl;/listen 9543 ssl;/' \
      -e 's@/srv/ravengate/backend/public/index.php@/var/www/html/public/index.php@' \
      -e 's@/var/log/nginx/ravengate-error.log@/dev/stderr@' "${temp}/site.conf" | sed '$d'
    # The rehearsal uses an isolated local issuer in place of a managed tenant.
    printf '%s\n' 'location /identity/ {' '  add_header Referrer-Policy "no-referrer" always;' \
      '  set $identity_upstream http://keycloak:8080;' '  proxy_pass $identity_upstream;' \
      '  proxy_set_header Host 127.0.0.1:9543;' '  proxy_set_header X-Forwarded-Host 127.0.0.1:9543;' \
      '  proxy_set_header X-Forwarded-Port 9543;' '  proxy_set_header X-Forwarded-Proto https;' \
      '  proxy_set_header X-Forwarded-For $remote_addr;' '}' '}'
    printf '\n}\n'
  } > "${temp}/nginx.conf"
  mv "${temp}/nginx.conf" "${STATE}/host-nginx.conf"
  rm -rf "${temp}"
}

publish_site() {
  if [[ "${1:-}" == --api-only ]]; then
    printf '<!doctype html><title>RavenGate local API</title><p>Local API is running.</p>\n' \
      > "${STATE}/site/200.html"
    cp "${STATE}/site/200.html" "${STATE}/site/index.html"
    return
  fi
  [[ -f "${ROOT}/frontend/build/200.html" ]] || fail 'build the frontend first with: cd frontend && npm run build'
  # This directory is generated and owned by this script.
  rsync -a --delete "${ROOT}/frontend/build/" "${STATE}/site/"
}

wait_for() {
  local url="$1" attempt=0
  until curl --silent --fail --output /dev/null --max-time 4 --cacert "${STATE}/tls/ca.pem" "${url}"; do
    attempt=$((attempt + 1))
    if [[ "${attempt}" -ge 120 ]]; then
      compose ps >&2
      fail "service did not become ready at ${url}"
    fi
    sleep 2
  done
}

case "${1:-}" in
  up)
    initialize
    publish_site "${2:-}"
    if [[ "${MODE}" == hosted-rehearsal ]]; then
      render_hosted_proxy
      compose up --detach --build --force-recreate
    else
      compose up --detach --build
      compose exec -T web nginx -s reload
    fi
    wait_for "${URL}/up"
    wait_for "${URL}/identity/realms/ravengate/.well-known/openid-configuration"
    python3 "${ROOT}/deploy/local/sync-brokers.py" "${STATE}"
    printf 'RavenGate local beta ready at %s\n' "${URL}"
    printf 'Verification mail: %s\nLocal CA: %s/tls/ca.pem\n' "${MAILPIT}" "${STATE}"
    ;;
  status)
    [[ -f "${MARKER}" ]] || fail 'no local beta state'
    compose ps
    ;;
  verify)
    [[ -f "${MARKER}" ]] || fail 'no local beta state'
    curl --silent --show-error --fail --cacert "${STATE}/tls/ca.pem" "${URL}/up" >/dev/null
    curl --silent --show-error --fail --cacert "${STATE}/tls/ca.pem" \
      "${URL}/identity/realms/ravengate/.well-known/openid-configuration" \
      | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["issuer"]==sys.argv[1]+"/identity/realms/ravengate"; print("OIDC issuer verified")' "${URL}"
    curl --silent --show-error --fail --cacert "${STATE}/tls/ca.pem" "${URL}/api/session" >/dev/null
    curl --silent --show-error --fail --cacert "${STATE}/tls/ca.pem" "${URL}/" >/dev/null
    printf 'Health, session and site responded successfully.\n'
    ;;
  down)
    [[ -f "${MARKER}" ]] || fail 'no local beta state'
    compose down --remove-orphans
    printf 'Stopped local beta. Data remains in its isolated volumes.\n'
    ;;
  reset)
    [[ "${2:-}" == --yes ]] || fail 'reset deletes local beta data; use reset --yes'
    [[ -f "${MARKER}" ]] || fail 'no local beta state'
    compose down --volumes --remove-orphans
    rm -rf "${STATE}"
    printf 'Removed local beta state and its volumes.\n'
    ;;
  *) fail 'usage: scripts/beta-local.sh up [--api-only] | status | verify | down | reset --yes' ;;
esac
