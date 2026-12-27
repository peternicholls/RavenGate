#!/usr/bin/env python3
"""Run RavenGate's independent, invite-only device trial. Keep the test inbox local."""
import argparse
import base64
import html
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".artifacts/device-trial"
DEPLOY = ROOT / "deploy/funnel"
ENV = STATE / "device.env"
BASE = "/ravengate"
PROJECT = "ravengate-device-trial"
PROXY = "http://127.0.0.1:"
SEATS = ("studio", "phone", "laptop", "tablet", "check-sender", "check-receiver")
COOKIE_NAMES = ("AUTH_SESSION_ID", "AUTH_SESSION_ID_LEGACY", "KC_RESTART", "KC_AUTH_SESSION_HASH",
                "KEYCLOAK_SESSION", "KEYCLOAK_IDENTITY", "KEYCLOAK_IDENTITY_LEGACY", "KC_LOCALE")


def run(args, **kwargs):
    return subprocess.run(args, check=True, cwd=ROOT, **kwargs)


def output(args):
    return subprocess.check_output(args, cwd=ROOT, text=True, timeout=30).strip()


def fail(message):
    raise SystemExit(message)


def write(path, contents, mode=0o600):
    if path.is_symlink():
        fail("Unexpected link in generated state.")
    temporary = path.with_name(path.name + ".new")
    with temporary.open("x", encoding="utf-8") as fh:
        fh.write(contents)
    temporary.chmod(mode)
    temporary.replace(path)


def host():
    status = json.loads(output(["tailscale", "status", "--json"]))
    domain = status.get("Self", {}).get("DNSName", "").rstrip(".")
    if status.get("BackendState") != "Running" or not re.fullmatch(r"[a-z0-9-]+\.[a-z0-9.-]+\.ts\.net", domain):
        fail("Connect Tailscale on this Mac first.")
    return domain


def settings():
    if not ENV.is_file() or not (STATE / ".owned").is_file() or STATE.is_symlink():
        fail("Run scripts/beta-funnel.py start first.")
    values = dict(line.split("=", 1) for line in ENV.read_text().splitlines() if line)
    if values["TRIAL_STATE"] != str(STATE) or not values["TRIAL_PORT"].isdigit():
        fail("The trial was initialised in a different location.")
    return values


def configure(port):
    domain = host()
    if STATE.is_symlink():
        fail("Unexpected trial state link.")
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    STATE.chmod(0o700)
    if not ENV.exists():
        if any(STATE.iterdir()):
            fail("Existing trial files need inspection before setup.")
        if output(["docker", "volume", "ls", "--filter", "label=com.docker.compose.project=" + PROJECT, "-q"]):
            fail("A device-trial database already exists. Recover its private configuration first.")
        values = {
            "TRIAL_STATE": str(STATE), "TRIAL_PORT": str(port), "TRIAL_HOST": domain,
            "APP_KEY": "base64:" + base64.b64encode(secrets.token_bytes(32)).decode(),
            "BETA_ALLOWED_EMAILS": ",".join(role + "@example.test" for role in SEATS),
        }
        for key in ("SIGNALING_HASH_KEY", "DB_PASSWORD", "DB_ROOT_PASSWORD", "ISSUER_DB_PASSWORD", "OIDC_CLIENT_SECRET"):
            values[key] = secrets.token_hex(32)
        users = {}
        for role in SEATS:
            groups = ["".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(4)) for _ in range(4)]
            users[role] = {"email": role + "@example.test", "password": "-".join(groups)}
        write(STATE / ".owned", "RavenGate device trial\n")
        write(STATE / "accounts.json", json.dumps(users, indent=2))
        write(ENV, "".join(f"{key}={value}\n" for key, value in values.items()))
    values = settings()
    if values["TRIAL_HOST"] != domain or values["TRIAL_PORT"] != str(port):
        fail("Keep the original Tailscale name and local port when restarting this trial.")
    users = json.loads((STATE / "accounts.json").read_text())
    generate_realm(values, users)
    generate_proxy(values)
    generate_access(domain, users)
    return values


def generate_realm(values, users):
    origin = "https://" + values["TRIAL_HOST"] + BASE
    if not re.fullmatch("[a-f0-9]{64}", values["ISSUER_DB_PASSWORD"]):
        fail("Invalid generated issuer database setting.")
    sql = ("CREATE DATABASE IF NOT EXISTS rg_issuer CHARACTER SET utf8mb4;\n"
           "CREATE USER IF NOT EXISTS 'rg_issuer'@'%' IDENTIFIED BY '" + values["ISSUER_DB_PASSWORD"] + "';\n"
           "GRANT ALL PRIVILEGES ON rg_issuer.* TO 'rg_issuer'@'%';\n")
    # Only these individual files are mounted into the unprivileged processes.
    # The enclosing directory remains accessible only to the local operator.
    write(STATE / "issuer-db.sql", sql, 0o644)
    realm = {
        "realm": "devices", "displayName": "RavenGate · Device trial", "loginTheme": "ravengate",
        "enabled": True, "sslRequired": "all", "registrationAllowed": False,
        "registrationEmailAsUsername": True, "loginWithEmailAllowed": True, "duplicateEmailsAllowed": False,
        "resetPasswordAllowed": False, "rememberMe": False, "editUsernameAllowed": False,
        "bruteForceProtected": True, "permanentLockout": False, "verifyEmail": True, "failureFactor": 5,
        "ssoSessionMaxLifespan": 28800, "eventsEnabled": False, "adminEventsEnabled": False,
        "clients": [{
            "clientId": "ravengate-devices", "name": "RavenGate", "enabled": True,
            "protocol": "openid-connect", "publicClient": False,
            "secret": values["OIDC_CLIENT_SECRET"], "standardFlowEnabled": True,
            "directAccessGrantsEnabled": False, "implicitFlowEnabled": False, "serviceAccountsEnabled": False,
            "redirectUris": [origin + "/auth/callback"], "attributes": {"pkce.code.challenge.method": "S256"},
            "defaultClientScopes": ["basic", "web-origins", "acr", "roles", "profile", "email"]
        }],
        "users": [{
            "username": user["email"], "email": user["email"], "firstName": "Trial", "lastName": name.title(),
            "enabled": True, "emailVerified": True, "credentials": [{
                "type": "password", "value": user["password"], "temporary": False
            }]
        } for name, user in users.items()]
    }
    folder = STATE / "realm"
    folder.mkdir(exist_ok=True)
    folder.chmod(0o755)
    write(folder / "devices-realm.json", json.dumps(realm), 0o644)
    theme = STATE / "theme"
    shutil.copytree(ROOT / "deploy/local/theme", theme, dirs_exist_ok=True)
    css = theme / "login/resources/css/ravengate.css"
    css.write_text(css.read_text().replace("url('/mark.svg')", "url('/ravengate/mark.svg')"))
    for path in [theme, *theme.rglob("*")]:
        path.chmod(0o755 if path.is_dir() else 0o644)


def generate_proxy(values):
    domain = values["TRIAL_HOST"]
    tls = STATE / "tls"
    tls.mkdir(exist_ok=True)
    if not (tls / "server.pem").is_file() or subprocess.run(
            ["openssl", "x509", "-checkend", "604800", "-noout", "-in", tls / "server.pem"],
            stdout=subprocess.DEVNULL).returncode:
        def openssl(*args):
            subprocess.run(["openssl", *args], check=True, cwd=tls, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        openssl("req", "-new", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
                "-nodes", "-days", "365", "-subj", "/CN=RavenGate internal issuer CA",
                "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign",
                "-addext", "subjectKeyIdentifier=hash", "-keyout", "ca.key", "-out", "ca.pem")
        openssl("req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
                "-subj", "/CN=" + domain, "-keyout", "server.key", "-out", "server.csr")
        write(tls / "server.ext", "subjectAltName=DNS:" + domain + "\nextendedKeyUsage=serverAuth\n"
              "basicConstraints=critical,CA:FALSE\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n")
        openssl("x509", "-req", "-days", "120", "-in", "server.csr", "-CA", "ca.pem", "-CAkey", "ca.key",
                "-CAcreateserial", "-extfile", "server.ext", "-out", "server.pem")
        (tls / "ca.pem").chmod(0o644)
        (tls / "ca.key").unlink()
    output(["openssl", "verify", "-x509_strict", "-purpose", "sslserver", "-verify_hostname", domain,
            "-CAfile", tls / "ca.pem", tls / "server.pem"])
    headers = json.loads((ROOT / "shared/signaling-protocol.json").read_text())["headers"].values()
    backend = []
    for key in headers:
        if not re.fullmatch(r"[A-Za-z-]+", key):
            fail("Unexpected signaling header name.")
        field = key.replace("-", "_")
        # Blank optional headers have protocol meaning. Preserve absence.
        backend.append("fastcgi_param HTTP_" + field.upper() + " $http_" + field.lower() + " if_not_empty;")
    cookies, maps = [], []
    for name in COOKIE_NAMES:
        var = "$idp_" + name.lower()
        cookie = "$cookie_" + name.lower()
        maps.append("map " + cookie + " " + var + ' { "" ""; default "' + name + "=" + cookie + '; "; }')
        cookies.append(var)
    text = (DEPLOY / "nginx.conf.template").read_text()
    text = text.replace("__HOST__", domain).replace("__SIGNAL_HEADERS__", "\n            ".join(backend))
    text = text.replace("__COOKIE_MAPS__", "\n    ".join(maps)).replace("__ISSUER_COOKIES__", "".join(cookies))
    write(STATE / "nginx.conf", text)


def build_site():
    source = ROOT / "frontend"
    if not (source / "node_modules/vite/bin/vite.js").is_file():
        subprocess.run(["npm", "ci"], check=True, cwd=source)
    with tempfile.TemporaryDirectory(prefix="web-build-", dir=STATE) as directory:
        work = Path(directory)
        front = work / "frontend"
        front.mkdir()
        for folder in ("src", "static"):
            shutil.copytree(source / folder, front / folder)
        for item in ("package.json", "package-lock.json", "tsconfig.json", "vite.config.ts"):
            shutil.copy2(source / item, front / item)
        shutil.copytree(ROOT / "shared", work / "shared")
        modules = front / "node_modules"
        modules.mkdir()
        for dependency in (source / "node_modules").iterdir():
            if not dependency.name.startswith(".vite"):
                (modules / dependency.name).symlink_to(dependency, target_is_directory=dependency.is_dir())
        env = dict(os.environ, VITE_RAVENGATE_BASE=BASE, RAVENGATE_BUILD_ID="device-trial")
        for flag in ("VITE_STUN_URL", "SIGNALING_TEST_PAGE"):
            env.pop(flag, None)
        subprocess.run(["npm", "run", "build"], cwd=front, env=env, check=True, stdout=subprocess.DEVNULL)
        build = front / "build"
        if not (build / "app.html").is_file() or BASE + "/app" not in (build / "index.html").read_text():
            fail("The trial website did not build at its own path.")
        site = STATE / "site"
        site.mkdir(exist_ok=True)
        run(["rsync", "-a", "--delete", str(build) + "/", str(site) + "/"])
        for p in [site, *site.rglob("*")]:
            p.chmod(0o755 if p.is_dir() else 0o644)


def generate_access(domain, users):
    url = "https://" + domain + BASE + "/"
    if shutil.which("swift"):
        run(["swift", DEPLOY / "website-qr.swift", url, STATE / "website.png"])
    cards = []
    for name in SEATS[:4]:
        credentials = users[name]
        cards.append('<article><strong>' + name.title() + '</strong><p>' + html.escape(credentials["email"]) +
                     '</p><details><summary>Show test password</summary><code>' +
                     html.escape(credentials["password"]) + '</code></details></article>')
    text = (DEPLOY / "access.html").read_text().replace("__URL__", url).replace("__CARDS__", "".join(cards))
    if not (STATE / "website.png").is_file():
        text = re.sub(r'<img src="website.png"[^>]+>', '', text)
    write(STATE / "Access.html", text)


def compose(*args):
    run(["docker", "compose", "-p", PROJECT, "--env-file", ENV, "-f", DEPLOY / "compose.yaml", *args])


def start(port):
    values = configure(port)
    build_site()
    compose("up", "--detach", "--build")
    # An atomic replacement of the generated config changes the mount inode.
    compose("up", "--detach", "--no-deps", "--force-recreate", "web")
    for attempt in range(90):
        try:
            verify(values, public=False)
            return
        except (OSError, ValueError):
            if attempt == 89:
                fail("The device site did not become ready. Inspect the trial containers.")
            time.sleep(2)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(url):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        response = opener.open(urllib.request.Request(url, headers={"Accept": "application/json"}), timeout=12)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, response.headers, response.read(2 * 1024 * 1024)


def route_status(values):
    current = json.loads(output(["tailscale", "serve", "status", "--json"]))
    authority = values["TRIAL_HOST"] + ":443"
    handlers = current.get("Web", {}).get(authority, {}).get("Handlers", {})
    matched = {k: v for k, v in handlers.items() if k == BASE or k.startswith(BASE + "/")}
    if matched and matched != {BASE: {"Proxy": PROXY + values["TRIAL_PORT"]}}:
        fail("This path has a different handler. No Tailscale settings were changed.")
    return current, authority, bool(matched)


def without_trial(config, authority):
    clean = json.loads(json.dumps(config))
    clean["Web"][authority]["Handlers"].pop(BASE, None)
    return clean


def verify(values, public):
    domain = values["TRIAL_HOST"]
    site = "https://" + domain + BASE
    prefix = site if public else PROXY + values["TRIAL_PORT"] + BASE
    if public:
        current, authority, active = route_status(values)
        if not active or current.get("AllowFunnel", {}).get(authority) is not True:
            raise ValueError("The RavenGate Funnel is not active.")
    status, _, body = request(prefix + "/")
    if status != 200 or body != (STATE / "site/index.html").read_bytes():
        raise ValueError("The website did not match this device build.")
    status, headers, body = request(prefix + "/api/session")
    if status != 200:
        raise ValueError("The session service is unavailable.")
    data = json.loads(body)
    if data.get("user") is not None or data.get("registration") is not False or data.get("providers") != ["email"]:
        raise ValueError("Unexpected trial sign-in settings.")
    session = next((line.lower() for line in headers.get_all("Set-Cookie", []) if line.startswith("rg_device_session=")), "")
    if not all(flag in session for flag in ("path=/ravengate;", "secure", "httponly", "samesite=lax")):
        raise ValueError("The device session is not properly scoped.")
    status, headers, _ = request(prefix + "/auth/login/email")
    issuer = urllib.parse.urlsplit(headers.get("Location", ""))
    if (status != 302 or issuer.scheme != "https" or issuer.netloc != domain
            or issuer.path != BASE + "/identity/realms/devices/protocol/openid-connect/auth"
            or urllib.parse.parse_qs(issuer.query).get("redirect_uri") != [site + "/auth/callback"]):
        raise ValueError("The sign-in redirect is not ready.")
    for path, status in (("/api/shares", 401), ("/auth/login/register", 404), ("/identity/admin/", 404),
                         ("/identity/realms/master", 404), ("/identity/realms/devices/protocol/openid-connect/token", 404),
                         ("/identity/realms/devices/.well-known/openid-configuration", 404),
                         ("/Access.html", 404), ("/accounts.json", 404), ("/.env", 404)):
        if request(prefix + path)[0] != status:
            raise ValueError("Unexpected access at a protected trial path.")
    print("Website, scoped cookies, sign-in redirect and private service boundaries verified.")


def mount(values, activate):
    if host() != values["TRIAL_HOST"]:
        fail("The active Tailscale device has changed.")
    before, authority, present = route_status(values)
    if activate:
        # On this Mac other applications already use shared public HTTPS.
        # Do not convert any existing private Serve port to Funnel.
        if before.get("AllowFunnel", {}).get(authority) is not True:
            fail("This hostname does not have the expected shared public HTTPS listener.")
        verify(values, False)
    if present != activate:
        target = PROXY + values["TRIAL_PORT"] if activate else "off"
        args = ["tailscale", "funnel"] + (["--bg"] if activate else [])
        run(args + ["--https=443", "--set-path=" + BASE, target], stdout=subprocess.DEVNULL, timeout=40)
        after, _, present = route_status(values)
        if present != activate or without_trial(before, authority) != without_trial(after, authority):
            fail("The shared listener changed unexpectedly. Check tailscale serve status.")
    if activate:
        verify(values, True)
        print("https://" + values["TRIAL_HOST"] + BASE + "/")
        print("Private access card on this Mac", STATE / "Access.html")
    else:
        print("The RavenGate route is off. Other applications are unchanged.")


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("start", "up", "publish", "verify", "status", "off", "down"))
    parser.add_argument("--port", type=int, help="Loopback port for an initial trial. Defaults to 19443.")
    args = parser.parse_args()
    if args.action in ("start", "up"):
        port = args.port if args.port is not None else int(settings()["TRIAL_PORT"]) if ENV.exists() else 19443
        if not 1024 <= port <= 65535:
            fail("Choose a local port from 1024 to 65535.")
        start(port)
        if args.action == "start":
            return
    values = settings()
    if args.action in ("up", "publish"):
        mount(values, True)
    elif args.action == "verify":
        verify(values, False)
        verify(values, True)
        print("https://" + values["TRIAL_HOST"] + BASE + "/")
    elif args.action in ("off", "down"):
        mount(values, False)
        if args.action == "down":
            compose("down")
    elif args.action == "status":
        current, authority, present = route_status(values)
        print("Local target", PROXY + values["TRIAL_PORT"])
        print("Public route", "https://" + values["TRIAL_HOST"] + BASE + "/"
              if present and current.get("AllowFunnel", {}).get(authority) else "off")
        compose("ps")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        raise SystemExit("Device trial operation failed. " + str(exc))
