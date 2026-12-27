#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "${1:-}" == "--lan" || "${1:-}" == "--lan-dry-run" || "${1:-}" == "--lan-stun" || "${1:-}" == "--lan-stun-dry-run" ]]; then
  exec python3 "$ROOT/scripts/beta-lan-trial.py" "$@"
fi
# Run against the existing isolated beta stack. The image is 3.34 GiB unpacked.
# No image is built from the checkout or from the synthetic account file.
python3 - "$ROOT" "$@" <<'PY'
import json
import os
from pathlib import Path
import shutil
import ssl
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request

root = Path(sys.argv[1]).resolve()
args = sys.argv[2:] or ["beta/connection.spec.ts", "-g", "cross-browser"]
native = args[0] == "--native-folder"
if native:
    if len(args) != 1:
        raise SystemExit("The native folder mode takes no additional arguments.")
    args = ["beta/native-folder.spec.ts"]
accounts = root / ".artifacts/beta-runtime/accounts.json"
if not accounts.is_file() or json.loads(accounts.read_text())["site"] != "https://localhost:9443":
    raise SystemExit("Start the isolated beta runtime first.")
account_data = json.loads(accounts.read_text())
seat = int(os.environ.get("BETA_SEAT_OFFSET", "88" if native else "80"))
if seat < 80 or seat > 88 or seat % 2:
    raise SystemExit("Choose an even BETA_SEAT_OFFSET from 80 to 88.")
if native and seat != 88:
    raise SystemExit("Native folder mode uses synthetic seat 88 only.")
state = accounts.parent
smoke = json.loads((state / "smoke-credentials.json").read_text())
tls = ssl.create_default_context(cafile=str(state / "tls/ca.pem"))
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=tls))
base = account_data["site"] + "/identity"
def request(path, data=None, token=None, form=False):
    headers = {"Accept": "application/json"}
    if token: headers["Authorization"] = "Bearer " + token
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        data = urllib.parse.urlencode(data).encode() if form else json.dumps(data).encode()
    req = urllib.request.Request(base + path, data=data, headers=headers)
    with opener.open(req, timeout=15) as response:
        body = response.read()
        return json.loads(body) if body else None
token = request("/realms/master/protocol/openid-connect/token", {
    "grant_type": "password", "client_id": "admin-cli",
    "username": smoke["keycloak_admin"]["username"], "password": smoke["keycloak_admin"]["password"]
}, form=True)["access_token"]
for role, index in (("sender", seat), ("receiver", seat + 1)):
    email = account_data["smoke_emails"][index]
    query = urllib.parse.urlencode({"username": email, "exact": "true"})
    if not request("/admin/realms/ravengate/users?" + query, token=token):
        request("/admin/realms/ravengate/users", {
            "username": email, "email": email, "firstName": "Beta", "lastName": role.title(),
            "enabled": True, "emailVerified": True,
            "credentials": [{"type": "password", "value": smoke["password"], "temporary": False}]
        }, token=token)
    account_data["email"][role] = {"email": email, "password": smoke["password"]}
del token, smoke
subprocess.run(["docker", "network", "inspect", "ravengate-beta-local_default"],
               stdout=subprocess.DEVNULL, check=True)
image = "mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199"
with tempfile.TemporaryDirectory(prefix="ravengate-browser-") as temp:
    work = Path(temp)
    front = work / "frontend"
    front.mkdir()
    shutil.copytree(root / "frontend/src", front / "src")
    shutil.copytree(root / "frontend/beta", front / "beta", ignore=shutil.ignore_patterns("*.json", "*.env*"))
    for file in ["package.json", "package-lock.json", "tsconfig.json", "beta.config.ts"]:
        shutil.copy2(root / "frontend" / file, front / file)
    (work / "shared").mkdir()
    shutil.copy2(root / "shared/signaling-protocol.json", work / "shared")
    (work / ".artifacts/beta-runtime").mkdir(parents=True)
    copied = work / ".artifacts/beta-runtime/accounts.json"
    copied.write_text(json.dumps(account_data))
    copied.chmod(0o600)
    (front / "beta.linux.config.ts").write_text(
        "import { defineConfig } from '@playwright/test';\n"
        "import base from './beta.config';\n"
        "export default defineConfig({ ...base, projects: [{name:'chrome', use:{browserName:'chromium', headless:process.env.BETA_NATIVE_FOLDER !== '1'}}], outputDir:'/tmp/rg-results' });\n"
    )
    (work / "proxy.cjs").write_text("""
const net = require('node:net');
for (const host of ['127.0.0.1', '::1']) {
  net.createServer(client => {
    const upstream = net.connect(9443, 'web');
    client.pipe(upstream).pipe(client);
    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  }).listen(9443, host);
}
""")
    # The proxy preserves the localhost HTTPS origin expected by the local issuer.
    native_env = ["-e", "BETA_NATIVE_FOLDER=1", "-e", "BETA_EMAIL_PAIR=1", "-e", "DISPLAY=:99"] if native else []
    native_start = (
        "mkdir -p /tmp/ravengate-native-test; "
        "printf 'Existing local file. RavenGate must leave this untouched.\\n' > /tmp/ravengate-native-test/existing.txt; "
        "Xvfb :99 -screen 0 1280x900x24 -ac -nolisten tcp >/tmp/xvfb.log 2>&1 & "
        "for i in {1..50}; do test -S /tmp/.X11-unix/X99 && break; sleep .1; done; "
        "test -S /tmp/.X11-unix/X99 || { echo 'Xvfb failed to start'; exit 1; }; "
    ) if native else ""
    command = [
        "docker", "run", "--rm", "--init", "--network", "ravengate-beta-local_default",
        "-e", "BETA_MIXED=1", "-e", "BETA_CHROME_CHANNEL=chromium", "-e", "CI=1",
        *native_env,
        "-v", f"{work}:/work:ro", image, "bash", "-lc",
        'node /work/proxy.cjs & mkdir -p /tmp/rg; cp -R /work/frontend /work/shared /tmp/rg/; '
        'mkdir -p /tmp/rg/.artifacts/beta-runtime; '
        'cp /work/.artifacts/beta-runtime/accounts.json /tmp/rg/.artifacts/beta-runtime/; '
        'cd /tmp/rg/frontend; npm ci --no-audit --no-fund >/tmp/npm-install.log 2>&1 || '
        '{ echo "Dependency installation failed"; exit 1; }; ' +
        native_start + 'exec npx playwright test --config beta.linux.config.ts "$@"',
        "beta-cross-browser", *args,
    ]
    result = subprocess.run(command, check=False)
    raise SystemExit(result.returncode)
PY
