#!/usr/bin/env python3
"""Restarts the application and then the database in the middle of an exchange, and checks that
both people carry on from the same place without a new approval (FR-004). Then stops both for five
minutes while the two people are connected directly, and checks that neither place is lost (SC-011)."""

import http.client
import json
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
SHARE = str(uuid.uuid4())
OUTAGE = 300
KEY = load_key()


def request(role, method, path, headers, body=None):
    """Tries again after no answer or a 5xx, with the same message, as the browser client does."""
    problem = None
    for _ in range(60):
        try:
            connection = http.client.HTTPSConnection("localhost", 8443, timeout=15, context=TLS)
            connection.request(method, path, body=body, headers={"Authorization": f"Bearer {sign(KEY, role + SHARE, SHARE, role)}", **headers})
            response = connection.getresponse()
            status, data = response.status, response.read()
            connection.close()
            if status == 200:
                return json.loads(data)
            problem = f"status {status}"
            if status < 500:
                break
        except OSError as error:
            problem = type(error).__name__
        time.sleep(0.5)
    raise SystemExit(f"restart check: {role} {path} gave {problem}")


def send(role, kind, payload, headers=None):
    envelope = {"type": kind, "version": 1, "msg_id": str(uuid.uuid4()), "timestamp": 1, "share_id": SHARE, "payload": payload}
    return request(role, "POST", "/signal/messages", {"Content-Type": "application/json"} | (headers or {}), json.dumps(envelope))["result"]


def receive(role, position=None):
    """Returns the types received and the new position."""
    headers = {"Raven-Share": SHARE} | ({} if position is None else {"Last-Event-ID": str(position)})
    items = request(role, "GET", "/signal/poll", headers)["items"]
    return [item["body"]["type"] for item in items], max([item["position"] for item in items if item["position"] is not None], default=position)


def compose(*arguments):
    subprocess.run([*COMPOSE, *arguments], check=True, capture_output=True)


def report(role, state, position):
    return send(role, "ping", {}, {"Raven-Direct": state, "Raven-Negotiation": "1", "Raven-Applied": str(position)})


def expect(wanted, got, when):
    if got != wanted:
        raise SystemExit(f"restart check: {when}: expected {wanted}, got {got}")


code = send("sender", "share_created", {})["code"]
_, ann = receive("sender")
send("sender", "share_approved", {"request_id": send("receiver", "share_join", {"code": code})["request_id"]})
_, bob = receive("receiver")
_, ann = receive("sender", ann)

send("sender", "sdp_offer", {"negotiation": 1, "sdp": "x"})
compose("restart", "app")
types, bob = receive("receiver", bob)
if types != ["sdp_offer"]:
    raise SystemExit(f"restart check: after restarting the application the receiver got {types}")

send("receiver", "sdp_answer", {"negotiation": 1, "sdp": "x"})
compose("restart", "database")
types, ann = receive("sender", ann)
if types != ["sdp_answer"]:
    raise SystemExit(f"restart check: after restarting the database the sender got {types}")
send("sender", "ice_candidate", {"negotiation": 1, "candidates": [{"candidate": "x"}]})
print("restart check: the exchange carried on after restarting the application and the database", flush=True)

send("sender", "sas_confirm", {"negotiation": 1, "confirmed": True})
send("receiver", "sas_confirm", {"negotiation": 1, "confirmed": True})
types, ann = receive("sender", ann)
expect(["sas_confirm"], types, "the sender before stepping back")
types, bob = receive("receiver", bob)
expect(["ice_candidate", "sas_confirm"], types, "the receiver before stepping back")
places = {"sender": ann, "receiver": bob}
for role, position in places.items():
    expect(True, report(role, "connected", position)["direct"], f"the {role} stepping back")

print(f"restart check: stopping the application and the database for {OUTAGE} s", flush=True)
compose("stop", "app", "database")
time.sleep(OUTAGE)
compose("start", "database")
compose("start", "app")
for role, position in places.items():
    answer = report(role, "connected", position)
    expect((True, False), (answer["direct"], answer["waiting"]), f"the {role} after the outage")

expect(False, report("receiver", "lost", bob)["direct"], "the lost connection")
for role, position in places.items():
    types, _ = receive(role, position)
    expect(["restart"], types, f"the {role} after the lost connection")
print("restart check: both people kept their places through the outage, and one new attempt started")
