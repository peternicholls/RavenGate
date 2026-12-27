#!/usr/bin/env python3
"""Run an isolated two-namespace beta trial. No ports are published."""
import json
import os
from pathlib import Path
import select
import shutil
import ssl
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[1]
IMAGE = "mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199"
STATE = ROOT / ".artifacts/beta-runtime"
SITE = "https://localhost:9443"
DEFAULT_NETWORK = "ravengate-beta-local_default"
ENGINE = os.environ.get("BETA_LAN_BROWSER", "firefox")
if ENGINE not in ("firefox", "chromium"):
    raise SystemExit("Choose firefox or chromium for the private network exercise.")
PROFILE = os.environ.get("BETA_LAN_PROFILE", "local")
if PROFILE not in ("isolated", "local"):
    raise SystemExit("Choose isolated or local for the receiver's test network.")
DRY = sys.argv[1:] in (["--lan-dry-run"], ["--lan-stun-dry-run"])
STUN = sys.argv[1:] in (["--lan-stun"], ["--lan-stun-dry-run"])
if sys.argv[1:] not in (["--lan"], ["--lan-dry-run"], ["--lan-stun"], ["--lan-stun-dry-run"]):
    raise SystemExit("Use a supported LAN trial mode.")
if not DRY and os.environ.get("BETA_SEAT_OFFSET", "86") != "86":
    raise SystemExit("The LAN trial uses synthetic seats 86 and 87 only.")


def docker(*args, input=None, timeout=60):
    result = subprocess.run(["docker", *args], input=input, text=True, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError("An isolated Docker operation failed.")
    return result.stdout.strip()


def credentials():
    accounts = json.loads((STATE / "accounts.json").read_text())
    if accounts["site"] != SITE:
        raise RuntimeError("Unexpected local beta origin.")
    smoke = json.loads((STATE / "smoke-credentials.json").read_text())
    context = ssl.create_default_context(cafile=str(STATE / "tls/ca.pem"))
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context))

    def request(path, data=None, token=None, form=False):
        headers = {"Accept": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        if data is not None:
            headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
            data = urllib.parse.urlencode(data).encode() if form else json.dumps(data).encode()
        req = urllib.request.Request(SITE + "/identity" + path, data=data, headers=headers)
        with opener.open(req, timeout=15) as response:
            body = response.read()
            return json.loads(body) if body else None

    token = request("/realms/master/protocol/openid-connect/token", {
        "grant_type": "password", "client_id": "admin-cli",
        "username": smoke["keycloak_admin"]["username"], "password": smoke["keycloak_admin"]["password"]
    }, form=True)["access_token"]
    result = {}
    for role, index in (("sender", 86), ("receiver", 87)):
        email = accounts["smoke_emails"][index]
        query = urllib.parse.urlencode({"username": email, "exact": "true"})
        if not request("/admin/realms/ravengate/users?" + query, token=token):
            request("/admin/realms/ravengate/users", {
                "username": email, "email": email, "firstName": "Beta", "lastName": role.title(),
                "enabled": True, "emailVerified": True,
                "credentials": [{"type": "password", "value": smoke["password"], "temporary": False}]
            }, token=token)
        result[role] = {"email": email, "password": smoke["password"]}
    return result


PROXY = r"""
const net = require('node:net');
const target = process.env.BETA_PROXY_TARGET;
function listen(host, port) {
  const server = net.createServer(client => {
    const upstream = target ? net.connect(19443, target) : net.connect(9443, 'web');
    client.pipe(upstream).pipe(client);
    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  });
  server.listen(port, host);
}
listen('127.0.0.1', 9443);
listen('::1', 9443);
if (!target) listen(process.env.BETA_LAN_IP, 19443);
"""

suffix = uuid.uuid4().hex[:12]
network = "rg-lan-" + suffix
containers = []
network_created = False
server = None
temporary = None
stage = "setup"
try:
    if not (STATE / "tls/ca.pem").is_file():
        raise RuntimeError("Start the isolated beta first.")
    subprocess.run(["openssl", "verify", "-x509_strict", "-purpose", "sslserver",
                    "-verify_hostname", "localhost", "-CAfile", str(STATE / "tls/ca.pem"),
                    str(STATE / "tls/server.pem")], check=True, capture_output=True)
    docker("image", "inspect", IMAGE)
    docker("network", "inspect", DEFAULT_NETWORK)
    docker("network", "create", "--internal", network)
    network_created = True
    if STUN:
        trial_root = ROOT / ".artifacts/beta"
        trial_root.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = tempfile.TemporaryDirectory(prefix="rg-stun-", dir=trial_root)
        work = Path(temporary.name)
        work.chmod(0o755)

    def start(label, primary):
        mounts = [
            (ROOT / "frontend/node_modules/playwright", "/trial/node_modules/playwright"),
            (ROOT / "frontend/node_modules/playwright-core", "/trial/node_modules/playwright-core"),
            (ROOT / "frontend/beta/lan-browser.mjs", "/trial/lan-browser.mjs"),
            (ROOT / "frontend/beta/lan-engine.mjs", "/trial/lan-engine.mjs"),
            (ROOT / "frontend/beta/lan-transfer.mjs", "/trial/lan-transfer.mjs"),
            (STATE / "tls/ca.pem", "/trial/ca.pem"),
            (STATE / "tls/server.pem", "/trial/server.pem"),
        ]
        if STUN:
            mounts += [(work, "/trial-assets"), (ROOT / "frontend/beta/lan-stun.cjs", "/trial/lan-stun.cjs")]
        flags = []
        for source, target in mounts:
            flags += ["--mount", f"type=bind,src={source},dst={target},readonly"]
        cid = docker("run", "-d", "--rm", "--init", "--name", "rg-" + label + "-" + suffix,
                     "--network", primary, "-e", "BETA_LAN_BROWSER=" + ENGINE, *flags, IMAGE, "sleep", "900")
        containers.append(cid)
        return cid

    sender = start("sender", DEFAULT_NETWORK)
    docker("network", "connect", network, sender)
    # The isolated receiver has no default route. The local comparison
    # gives both peers the same ordinary beta bridge and a separate private
    # side channel for the test harness. Neither mode publishes ports.
    receiver = start("receiver", DEFAULT_NETWORK if PROFILE == "local" else network)
    if PROFILE == "local":
        docker("network", "connect", network, receiver)

    def address(container, bridge=network):
        data = json.loads(docker("inspect", container))[0]["NetworkSettings"]["Networks"]
        return data[bridge]["IPAddress"]

    sender_ip, receiver_ip = address(sender), address(receiver)
    if not sender_ip or not receiver_ip or sender_ip == receiver_ip:
        raise RuntimeError("The isolated network addresses are unavailable.")
    if STUN:
        # Listen on the primary LAN being tested. The secondary network
        # carries the test controller and may use a different interface.
        bridge = DEFAULT_NETWORK if PROFILE == "local" else network
        binding_ip, binding_peer = address(sender, bridge), address(receiver, bridge)
        stage = "isolated static build"
        front = work / "frontend"
        front.mkdir()
        for name in ("src", "static"):
            shutil.copytree(ROOT / "frontend" / name, front / name)
        for name in ("package.json", "package-lock.json", "tsconfig.json", "vite.config.ts"):
            shutil.copy2(ROOT / "frontend" / name, front / name)
        shutil.copytree(ROOT / "shared", work / "shared")
        modules = front / "node_modules"
        modules.mkdir()
        for module in (ROOT / "frontend/node_modules").iterdir():
            if not module.name.startswith(".vite"):
                (modules / module.name).symlink_to(module, target_is_directory=module.is_dir())
        env = {**os.environ, "VITE_STUN_URL": "stun:" + binding_ip + ":3478", "RAVENGATE_BUILD_ID": "local-stun-trial"}
        build = subprocess.run(["npm", "run", "build"], cwd=front, env=env, capture_output=True, timeout=120)
        if build.returncode or not (front / "build/app.html").is_file():
            raise RuntimeError("The isolated static build failed.")
        needle = env["VITE_STUN_URL"].encode()
        if not any(needle in asset.read_bytes() for asset in (front / "build/_app").rglob("*.js")):
            raise RuntimeError("The isolated build did not include the local discovery fixture.")
        docker("exec", "-d", "-u", "pwuser", "-e", "BETA_STUN_IP=" + binding_ip,
               "-e", "BETA_STUN_PEER=" + binding_peer, sender, "node", "/trial/lan-stun.cjs")
        docker("exec", "-u", "pwuser", sender, "sh", "-c",
               'for i in $(seq 1 30); do grep -q ":0D96 " /proc/net/udp && exit 0; sleep .1; done; exit 1')
    for cid in containers if ENGINE == "firefox" else ():
        # Trust only the local beta CA in each disposable Firefox installation.
        policy = (
            "mkdir -p /ms-playwright/firefox-1589/firefox/distribution; "
            "printf '%s' '{\"policies\":{\"Certificates\":{\"Install\":[\"/trial/ca.pem\"]}}}' "
            "> /ms-playwright/firefox-1589/firefox/distribution/policies.json"
        )
        docker("exec", "-u", "0", cid, "sh", "-c", policy)

    docker("exec", "-d", "-u", "pwuser", "-e", "BETA_LAN_IP=" + sender_ip,
           sender, "node", "-e", PROXY)
    docker("exec", "-d", "-u", "pwuser", "-e", "BETA_PROXY_TARGET=" + sender_ip,
           receiver, "node", "-e", PROXY)
    server = subprocess.Popen(
        ["docker", "exec", "-i", "-u", "pwuser", "-e", "BETA_LAN_IP=" + receiver_ip,
         receiver, "node", "/trial/lan-browser.mjs"],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True
    )
    if not select.select([server.stdout], [], [], 40)[0]:
        raise RuntimeError("The isolated browser did not start.")
    line = server.stdout.readline()
    if not line:
        raise RuntimeError("The isolated browser did not start.")
    endpoint = json.loads(line)["endpoint"]
    stage = "local TLS and browser check"
    config = {"site": SITE, "endpoint": endpoint, "dry": True, "stun": STUN, "blocked": PROFILE == "isolated"}
    result = subprocess.run(
        ["docker", "exec", "-i", "-u", "pwuser", sender, "node", "/trial/lan-transfer.mjs"],
        input=json.dumps(config), text=True, capture_output=True, timeout=90
    )
    if result.returncode:
        raise RuntimeError("The local TLS and browser check failed.")
    if DRY:
        print("PASS: two isolated", ENGINE, "browsers verified the local TLS endpoint.")
    else:
        stage = "synthetic account setup"
        config.update(credentials())
        config["dry"] = False
        stage = "authenticated transfer"
        result = subprocess.run(
            ["docker", "exec", "-i", "-u", "pwuser", sender, "node", "/trial/lan-transfer.mjs"],
            input=json.dumps(config), text=True, capture_output=True, timeout=210
        )
        # The test emits only fixed stage names and error types.
        if STUN:
            counts = json.loads(docker("exec", "-u", "pwuser", sender, "cat", "/tmp/rg-stun-counts.json"))
            print("STUN responses sender/receiver:", int(counts["sender"]), int(counts["receiver"]),
                  "received sender/receiver:", int(counts["receivedSender"]), int(counts["receivedReceiver"]),
                  "other:", int(counts["other"]), "malformed:", int(counts["malformed"]),
                  "unsupported:", int(counts["unsupported"]), "fingerprint:", int(counts["fingerprint"]))
        if result.returncode:
            detail = result.stderr.strip()
            allowed = ("FAIL at browser startup (", "FAIL at authenticated sign-in (",
                       "FAIL at invitation (", "FAIL at approval (", "FAIL at file transfer (",
                       "FAIL at direct connection and comparison (", "FAIL at blocked network guidance (")
            print(detail if detail.startswith(allowed) and len(detail) < 100 else "FAIL: isolated transfer.")
            sys.exit(1)
        if PROFILE == "isolated":
            print("PASS: both participants were shown network failure guidance before file selection.")
        else:
            print("PASS: authenticated direct transfer and independent SHA-256 across two network namespaces.")
            if STUN and not (counts["sender"] and counts["receiver"]):
                print("FAIL: the direct path worked without confirming both discovery responses.")
                sys.exit(1)
except (RuntimeError, OSError, ValueError, subprocess.SubprocessError):
    print("FAIL: " + stage + ".")
    sys.exit(1)
finally:
    if server:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait()
    for cid in reversed(containers):
        subprocess.run(["docker", "rm", "-f", cid], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if network_created:
        subprocess.run(["docker", "network", "rm", network], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if temporary:
        temporary.cleanup()
