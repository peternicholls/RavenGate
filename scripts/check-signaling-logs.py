#!/usr/bin/env python3
"""Sends marked synthetic requests to the acceptance environment, then searches its real logs and
stored events for the marks. Fails if any is found (FR-031, SC-008)."""

import http.client
import json
import re
import secrets
import socket
import ssl
import subprocess
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / ".artifacts/acceptance"
sys.path.insert(0, str(ROOT / "scripts"))
from signaling_principals import load_key, sign  # noqa: E402

COMPOSE = ["docker", "compose", "--env-file", str(STATE / "acceptance.env"), "-f", str(ROOT / "backend/compose.acceptance.yaml")]
TLS = ssl.create_default_context(cafile=str(STATE / "ca.pem"))
MARK = "mark" + secrets.token_hex(6)
SHARE, MESSAGE = str(uuid.uuid4()), str(uuid.uuid4())


def compose(*arguments, text=None):
    done = subprocess.run([*COMPOSE, *arguments], input=text, capture_output=True, text=True, check=True)
    return done.stdout + done.stderr


def request(method, path, headers=None, body=None, port=8443):
    connection = (http.client.HTTPSConnection("localhost", port, timeout=15, context=TLS) if port == 8443
                  else http.client.HTTPConnection("localhost", port, timeout=15))
    connection.request(method, path, body=body, headers={"User-Agent": f"{MARK}agent", "Referer": f"https://{MARK}referer.test/",
                                                         "Cookie": f"{MARK}cookie=1", **(headers or {})})
    response = connection.getresponse()
    data = response.read()
    connection.close()
    return response.status, data


def message(token, kind, payload, **changes):
    envelope = {"type": kind, "version": 1, "msg_id": str(uuid.uuid4()), "timestamp": 1, "share_id": SHARE, "payload": payload, **changes}
    return request("POST", "/signal/messages", {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}, json.dumps(envelope))


def expect(status, answer):
    if answer[0] != status:
        raise SystemExit(f"log check: expected {status} but got {answer[0]}, so the marked requests did not run as planned")
    return json.loads(answer[1]) if answer[1].startswith(b"{") else None


def send_marked_requests():
    """Uses every route, and fails in as many different ways as it can. Returns every marked value."""
    key = load_key()
    sender, receiver = (sign(key, f"{MARK}{role}", SHARE, role) for role in ("sender", "receiver"))
    headers = {"Authorization": f"Bearer {sender}", "Raven-Share": SHARE}

    code = expect(200, message(sender, "share_created", {}))["result"]["code"]
    expect(200, request("GET", "/signal/poll", headers))
    expect(403, message(receiver, "share_join", {"code": f"{MARK}code"}))
    join = expect(200, message(receiver, "share_join", {"code": code}))["result"]["request_id"]
    expect(200, message(sender, "share_approved", {"request_id": join}))
    expect(200, message(sender, "sdp_offer", {"negotiation": 1, "sdp": f"{MARK}sdp"}, msg_id=MESSAGE))
    expect(200, message(sender, "ice_candidate", {"negotiation": 1, "candidates": [{"candidate": f"{MARK}candidate"}]}))

    # Refusals, including values in places where they are not allowed.
    expect(400, message(sender, f"{MARK}type", {f"{MARK}field": 1}))
    expect(400, request("GET", f"/signal/poll?share={SHARE}&{MARK}query=1", headers))
    expect(404, request("GET", f"/signal/{MARK}path/{SHARE}", headers))
    ping = json.dumps({"type": "ping", "version": 1, "msg_id": str(uuid.uuid4()), "timestamp": 1, "share_id": SHARE, "payload": {}})
    expect(400, request("POST", "/signal/messages", headers | {"Raven-Direct": f"{MARK}direct", "Raven-Negotiation": f"{MARK}attempt"}, ping))
    expect(401, request("GET", "/signal/stream", {"Authorization": f"Bearer {MARK}token", "Raven-Share": SHARE}))
    expect(413, request("POST", "/signal/messages", headers, f"{MARK}large" * 1000))
    expect(413, request("POST", "/signal/messages", headers, f"{MARK}larger" * 10_000))
    expect(405, request("DELETE", "/signal/messages", headers, f"{MARK}method"))
    expect(403, request("GET", f"/signal/poll?{MARK}plain=1", headers, port=8880))
    expect(200, request("GET", f"/up?{MARK}health=1"))

    # Clients that disconnect at awkward moments, and a request that nginx itself cannot read.
    for text in (f"POST /signal/messages HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {sender}\r\nContent-Length: 500\r\n\r\n{MARK}partial",
                 f"GET /signal/stream HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer {sender}\r\nRaven-Share: {SHARE}\r\n\r\n",
                 f"GET /signal/{MARK}broken\x01 HTTP/9.9\r\n{MARK}\r\n\r\n"):
        with socket.create_connection(("localhost", 8443), timeout=5) as raw, TLS.wrap_socket(raw, server_hostname="localhost") as secure:
            secure.sendall(text.encode())
            time.sleep(0.5)
    expect(200, request("POST", "/signal/leave", headers))
    return {"mark": MARK, "share": SHARE, "message identifier": MESSAGE, "join code": code, "request identifier": join,
            "sender principal": sender[:40], "receiver principal": receiver[:40], "signing key": key}


def main():
    marks = send_marked_requests()
    time.sleep(2)
    found = []

    sources = {name: compose("logs", "--no-color", "--no-log-prefix", name) for name in ("web", "app", "database")}
    # Anything written to files inside the containers instead of their output.
    sources["app files"] = compose("exec", "-T", "app", "sh", "-c", "cat storage/logs/* /var/log/* 2>/dev/null; true")
    sources["web files"] = compose("exec", "-T", "web", "sh", "-c", "find /var/log -type f -exec cat {} + 2>/dev/null; true")
    query = lambda sql: compose("exec", "-T", "database", "sh", "-c", 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" --batch ravengate', text=sql)
    sources["stored events"] = query("select * from signal_events;")

    # The search proves nothing unless the logs really describe these requests.
    for source, expected in {"web": ["POST messages 200", "GET poll 400", "GET stream 401", "POST messages 413", "GET other_signal 404"],
                             "app": ['"event":"refused"', '"event":"stream_opened"'], "database": ["ready for connections"],
                             "stored events": ["malformed", "unauthenticated", "stream_opened"]}.items():
        found += [f"{source}: the expected entry {entry!r} is absent" for entry in expected if entry not in sources[source]]
    settings = query("show variables where variable_name in ('general_log', 'slow_query_log');")
    if re.findall(r"\bON\b", settings):
        found.append("database: a query log is turned on")

    for source, text in sources.items():
        found += [f"{source}: contains the {name}" for name, value in marks.items() if value.lower() in text.lower()]
    for source in ("web", "app", "stored events"):
        if re.search(r"\b\d{1,3}(\.\d{1,3}){3}\b", sources[source]):
            found.append(f"{source}: contains a network address")

    # Outside the message queue, nothing that identifies a person or reveals a code is stored as sent.
    dump = compose("exec", "-T", "database", "sh", "-c", 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --ignore-table=ravengate.signal_messages ravengate')
    if "signal_join_attempts" not in dump:
        found.append("database contents: the dump is incomplete")
    found += [f"database contents: contain the {name}" for name in ("mark", "join code", "sender principal", "receiver principal", "signing key") if marks[name].lower() in dump.lower()]

    for line in found:
        print(f"log check: {line}", file=sys.stderr)
    if not found:
        print(f"log check: no marked value or network address in {', '.join(sources)}")
    sys.exit(1 if found else 0)


if __name__ == "__main__":
    main()
