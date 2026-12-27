#!/usr/bin/env python3
"""Runs the load profile in specs/002-signaling-control-plane/research.md, R15.

Measures streams, then polls, then overloads and the recovery from each, and then new shares while
ten pairs have stepped back. It fails if SC-003 or SC-010 is not met, or if the service does not
recover within five minutes. Synthetic data only.
"""

import argparse
import http.client
import json
import math
import ssl
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path

from signaling_principals import load_key, sign

ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / ".artifacts/acceptance"
OUTPUT = ROOT / ".artifacts/signaling"
HOST, PORT = "localhost", 8443

TIMEOUT = 10
MESSAGE_LIMIT_MS, REQUEST_LIMIT_MS = 2000, 1000  # SC-003, 95th percentile
PLACES = 6
ORDINARY = ("ping", "candidate", "up")
CANDIDATE_EVERY, PING_EVERY, UP_EVERY = 5, 2, 2
MINUTES, WARM_UP, OVERLOAD, BEFORE_OVERLOAD = 15, 60, 60, 60
RECOVERY_PERIOD, RECOVERY_NEEDED, RECOVERY_LIMIT = 10, 3, 300
PROVISIONAL_RECOVERY = 60
DIRECT_PAIRS, DIRECT_MINUTES, CHECK_IN_EVERY, QUIET = 10, 5, 60, 5

# R15 uses the first two overloads. The third is harsher, and the runbook's practice depends on it.
OVERLOADS = {"overload-stream": ("stream", False), "overload-poll": ("poll", False), "overload": ("stream", True)}
PARTS = ("stream", "poll", *OVERLOADS, "stepped-back")

TLS = None


def percentile_95(samples):
    """Nearest rank, with nothing removed."""
    ordered = sorted(samples)
    return ordered[math.ceil(0.95 * len(ordered)) - 1] if ordered else None


class Results:
    """Everything measured in one phase. Times are from one monotonic clock."""

    def __init__(self):
        self.lock = threading.Lock()
        self.requests = []  # kind, started, milliseconds, succeeded, detail, due
        self.timetable = []  # kind, first due, seconds between
        self.sent, self.received = {}, {}
        self.repeated = 0
        self.problems = []
        self.capacity_refusals = 0

    def request(self, kind, started, succeeded, detail="", due=None):
        with self.lock:
            self.requests.append((kind, started, (time.monotonic() - started) * 1000, succeeded, detail, started if due is None else due))

    def due(self, kind, start, end):
        """How many requests the timetable starts between two times."""
        def before(limit, first, seconds):
            return max(0, math.ceil((limit - first) / seconds))
        return sum(before(end, first, seconds) - before(start, first, seconds)
                   for name, first, seconds in self.timetable if name == kind)

    def answered(self, kind, start, end):
        with self.lock:
            return sum(1 for r in self.requests if r[0] == kind and start <= r[5] < end)

    def wait_for_answers(self, start, end):
        """Waits until every request due between two times has an answer, or could no longer get one."""
        while time.monotonic() < end + TIMEOUT + 1:
            if time.monotonic() >= end and all(self.answered(kind, start, end) >= self.due(kind, start, end) for kind in ORDINARY):
                return
            time.sleep(0.1)

    def problem(self, text):
        with self.lock:
            self.problems.append(text)


class Client:
    """One synthetic user. Each kind of request has its own connection, as in a browser."""

    def __init__(self, share, role, method, results, key):
        self.share, self.role, self.method, self.results = share, role, method, results
        self.token = "Bearer " + sign(key, f"load-{role}-{share[:8]}", share, role)
        self.position = None
        self.stop, self.offer_arrived, self.confirmation_arrived = threading.Event(), threading.Event(), threading.Event()
        self.threads = []

    def call(self, connection, method, path, headers=None, body=None):
        connection.request(method, path, body=body, headers={"Authorization": self.token, **(headers or {})})
        response = connection.getresponse()
        return response.status, response.read()

    @staticmethod
    def connection():
        return http.client.HTTPSConnection(HOST, PORT, timeout=TIMEOUT, context=TLS)

    def envelope(self, kind, payload):
        return json.dumps({"type": kind, "version": 1, "msg_id": str(uuid.uuid4()), "timestamp": int(time.time() * 1000),
                           "share_id": self.share, "payload": payload}, separators=(",", ":"))

    def send(self, kind, payload, connection=None, extra=None):
        """Sends one message and returns its result. Raises if it was not accepted."""
        own = connection or self.connection()
        headers = {"Content-Type": "application/json", **(extra or {})}
        if self.position is not None:
            headers["Raven-Applied"] = str(self.position)
        status, body = self.call(own, "POST", "/signal/messages", headers, self.envelope(kind, payload))
        if connection is None:
            own.close()
        if status != 200:
            raise RuntimeError(f"{kind}: {status} {json.loads(body)['error']}")
        return json.loads(body)["result"]

    def timed(self, kind, action, connection, due=None):
        started = time.monotonic()
        try:
            action()
            self.results.request(kind, started, True, due=due)
        except Exception as error:  # Any failure counts, whatever caused it.
            self.results.request(kind, started, False, f"{type(error).__name__}: {error}"[:200], due=due)
            connection.close()

    def every(self, kind, seconds, offset, action):
        """Keeps to a fixed timetable, so that a slow answer does not reduce the load."""
        first = time.monotonic() + offset
        with self.results.lock:
            self.results.timetable.append((kind, first, seconds))

        def run():
            connection, number = self.connection(), 0
            while not self.stop.wait(max(0, first + number * seconds - time.monotonic())):
                action(connection, first + number * seconds)
                number += 1
            connection.close()
        self.start(run)

    def start(self, target):
        thread = threading.Thread(target=target, daemon=True)
        thread.start()
        self.threads.append(thread)

    # Receiving

    def apply(self, item):
        body = item["body"]
        if item["position"] is not None:
            if self.position is not None and item["previous_position"] is not None and item["previous_position"] > self.position:
                self.results.problem("a client missed an item")
            self.position = item["position"]
        if body["type"] == "resync":
            self.results.problem("an unexpected resynchronisation")
        elif body["type"] == "session_ended" and not self.stop.is_set():
            self.results.problem(f"a session ended: {body['reason']}")
        elif body["type"] == "sdp_offer":
            self.offer_arrived.set()
        elif body["type"] == "sas_confirm" and body["payload"].get("confirmed") is True:
            self.confirmation_arrived.set()
        elif body["type"] == "trust_failed":
            self.results.problem("the synthetic comparison expired or failed")
        elif body["type"] == "ice_candidate":
            for candidate in body["payload"]["candidates"]:
                with self.results.lock:
                    if candidate["id"] in self.results.received:
                        self.results.repeated += 1
                    self.results.received[candidate["id"]] = time.monotonic()

    def receive_once(self, connection):
        """Holds one stream or poll. Returns the seconds to wait before the next."""
        headers = {"Authorization": self.token, "Raven-Share": self.share}
        if self.position is not None:
            headers["Last-Event-ID"] = str(self.position)
        connection.request("GET", f"/signal/{self.method}", headers=headers)
        response = connection.getresponse()
        if response.status != 200:
            error = json.loads(response.read())["error"]
            if error["category"] == "capacity":
                with self.results.lock:
                    self.results.capacity_refusals += 1
                return error["retry_after_ms"] / 1000
            raise RuntimeError(f"{self.method}: {response.status} {error}")
        if self.method == "poll":
            answer = json.loads(response.read())
            for item in answer["items"]:
                self.apply(item)
            if answer["reason"] == "capacity":
                with self.results.lock:
                    self.results.capacity_refusals += 1
            return answer["retry_after_ms"] / 1000
        while line := response.readline():
            if line.startswith(b"data: "):
                self.apply(json.loads(line[6:]))
            if self.stop.is_set():
                connection.close()
                return 0
        return 0

    def receive(self, impatient=False):
        def run():
            connection = self.connection()
            while not self.stop.is_set():
                try:
                    wait = self.receive_once(connection)
                except Exception as error:
                    connection.close()
                    if not self.stop.is_set():
                        self.results.problem(f"{self.method}: {type(error).__name__}: {error}"[:200])
                    wait = 1
                self.stop.wait(1 if impatient and wait else wait)
            connection.close()
        self.start(run)

    # Sending

    def send_candidate(self, connection, due=None):
        identifier = str(uuid.uuid4())
        candidate = {"id": identifier, "candidate": ""}
        candidate["candidate"] = "x" * (450 - len(json.dumps(candidate, separators=(",", ":"))))
        with self.results.lock:
            self.results.sent[identifier] = time.monotonic()
        self.timed("candidate", lambda: self.send("ice_candidate", {"negotiation": 1, "candidates": [candidate]}, connection), connection, due)

    def ping(self, connection, due=None):
        self.timed("ping", lambda: self.send("ping", {}, connection), connection, due)

    def up(self, connection, due=None):
        def request():
            status, _ = self.call(connection, "GET", "/up")
            if status != 200:
                raise RuntimeError(f"/up: {status}")
        self.timed("up", request, connection, due)

    def check_in(self, connection, due=None):
        def request():
            answer = self.send("ping", {}, connection, {"Raven-Direct": "connected", "Raven-Negotiation": "1"})
            if not answer["direct"] or answer["waiting"]:
                raise RuntimeError(f"unexpected answer: {answer}")
        self.timed("check_in", request, connection, due)

    def step_back(self, offset):
        """Reports a direct connection, closes the stream, and from then on only checks in."""
        connection = self.connection()
        self.check_in(connection)
        connection.close()
        self.halt()
        self.stop, self.threads = threading.Event(), []
        self.every("check_in", CHECK_IN_EVERY, offset * CHECK_IN_EVERY, self.check_in)

    def begin(self, offset):
        self.every("candidate", CANDIDATE_EVERY, offset * CANDIDATE_EVERY, self.send_candidate)
        self.every("ping", PING_EVERY, offset * PING_EVERY, self.ping)
        self.every("up", UP_EVERY, (offset + 0.5) % 1 * UP_EVERY, self.up)

    def halt(self):
        self.stop.set()
        for thread in self.threads:
            thread.join(TIMEOUT + 5)

    def finish(self):
        self.halt()
        connection = self.connection()
        self.call(connection, "POST", "/signal/leave", {"Raven-Share": self.share})
        connection.close()


def open_share(methods, results, key, impatient=False):
    """Completes approval, then exchanges an offer and an answer of 6 to 8 KB."""
    share = str(uuid.uuid4())
    sender, receiver = (Client(share, role, method, results, key) for role, method in zip(("sender", "receiver"), methods))
    code = sender.send("share_created", {})["code"]
    first, sender.method = sender.method, "poll"
    connection = sender.connection()
    sender.receive_once(connection)
    connection.close()
    sender.method = first
    request = receiver.send("share_join", {"code": code})["request_id"]
    sender.send("share_approved", {"request_id": request})
    if not impatient:
        sender.receive()
        receiver.receive()
        sender.send("sdp_offer", {"negotiation": 1, "sdp": "o" * 7000})
        if not receiver.offer_arrived.wait(TIMEOUT):
            raise SystemExit("The offer did not arrive while preparing the load.")
        receiver.send("sdp_answer", {"negotiation": 1, "sdp": "a" * 7000})
    return [sender, receiver]


class Sampler:
    """Records busy workers and held connections from inside the application container."""

    def __init__(self):
        command = ["docker", "compose", "--env-file", str(STATE / "acceptance.env"), "-f", str(ROOT / "backend/compose.acceptance.yaml"), "exec", "-T", "app", "php"]
        self.samples = []
        with open(ROOT / "scripts/signaling-sampler.php") as script:
            self.process = subprocess.Popen(command, stdin=script, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in self.process.stdout:
            self.samples.append((time.monotonic(), json.loads(line)))

    def peak(self, start, end):
        chosen = [sample for at, sample in self.samples if start <= at <= end]
        if len(chosen) < (end - start) * 2:
            raise SystemExit("The worker samples are incomplete, so the run proves nothing.")
        return {"busy_workers": max(s["busy"] for s in chosen), "held_connections": max(s["held"] for s in chosen)}

    def close(self):
        self.process.terminate()


def summarise(results, start, end):
    """The figures for requests that were due, and messages that were sent, between two times."""
    summary = {}
    for kind in ORDINARY:
        chosen = [r for r in results.requests if r[0] == kind and start <= r[5] < end]
        summary[kind] = {"requests": len(chosen), "unanswered": results.due(kind, start, end) - len(chosen), "failed": sum(not r[3] for r in chosen),
                         "p95_ms": round(percentile_95([r[2] for r in chosen]) or 0, 1), "slowest_ms": round(max((r[2] for r in chosen), default=0), 1)}
    chosen = {i: at for i, at in results.sent.items() if start <= at < end}
    delays = [(results.received[i] - at) * 1000 for i, at in chosen.items() if i in results.received]
    summary["messages"] = {"sent": len(chosen), "missing": len(chosen) - len(delays), "repeated": results.repeated,
                           "p95_ms": round(percentile_95(delays) or 0, 1), "slowest_ms": round(max(delays, default=0), 1)}
    return summary


def meets_sc003(summary):
    return (summary["messages"]["sent"] > 0 and summary["messages"]["p95_ms"] <= MESSAGE_LIMIT_MS
            and summary["messages"]["missing"] == 0 and summary["messages"]["repeated"] == 0
            and summary["ping"]["p95_ms"] <= REQUEST_LIMIT_MS
            and complete(summary))


def complete(summary):
    """Whether every ordinary request that was due was made, answered and successful."""
    return all(summary[kind]["requests"] > 0 and summary[kind]["unanswered"] == 0 and summary[kind]["failed"] == 0 for kind in ORDINARY)


def confirm_pair(pair):
    """Finish the synthetic comparison, without claiming an active direct connection."""
    for client in pair:
        client.send("sas_confirm", {"negotiation": 1, "confirmed": True})
    if not all(client.confirmation_arrived.wait(TIMEOUT) for client in pair):
        raise SystemExit("Bilateral confirmations did not arrive while preparing the load.")


def begin_load(method, results, key):
    # Phase 003 expires an unanswered comparison after ten minutes. Exercise
    # the full duration and request mix with both confirmations recorded,
    # deliberately withholding directConnected to keep all six places busy.
    clients = []
    for _ in range(3):
        pair = open_share((method, method), results, key)
        confirm_pair(pair)
        clients.extend(pair)
    for index, client in enumerate(clients):
        client.begin(index / len(clients))
    return clients


def measure(method, sampler, key, minutes):
    results = Results()
    clients = begin_load(method, results, key)
    print(f"{method}: warming up for {WARM_UP} s, then measuring for {minutes} min", flush=True)
    time.sleep(WARM_UP)
    start = time.monotonic()
    end = start + minutes * 60
    time.sleep(minutes * 60)
    peak = sampler.peak(start, end)
    # Requests and messages sent near the end are still being answered and delivered.
    time.sleep(3)
    results.wait_for_answers(start, end)
    summary = summarise(results, start, end)
    problems = list(results.problems)
    for client in clients:
        client.finish()
    summary |= {"peak": peak, "problems": problems, "capacity_refusals": results.capacity_refusals, "minutes": minutes}
    summary["passed"] = meets_sc003(summary) and peak["held_connections"] <= PLACES and not problems
    return summary


def stepped_back(sampler, key):
    """Measures three new shares while ten pairs are connected directly (SC-010)."""
    results, pairs = Results(), []
    for _ in range(DIRECT_PAIRS):
        pair = open_share(("stream", "stream"), results, key)
        confirm_pair(pair)
        for client in pair:
            client.step_back(len(pairs) / (2 * DIRECT_PAIRS))
            pairs.append(client)
    print(f"stepped back: {len(pairs)} clients", flush=True)
    # The service notices a closed stream within about two seconds.
    time.sleep(3)
    quiet = time.monotonic()
    time.sleep(QUIET)
    held = sampler.peak(quiet, time.monotonic())["held_connections"]

    summary = measure("stream", sampler, key, DIRECT_MINUTES)
    for client in pairs:
        client.finish()
    checks = [request for request in results.requests if request[0] == "check_in"]
    failed = [request[4] for request in checks if not request[3]]
    summary |= {"stepped_back_clients": len(pairs), "held_while_only_stepped_back": held, "check_ins": len(checks),
                "failed_check_ins": failed, "stepped_back_problems": results.problems}
    # With six new clients and six places, a stepped-back client that held one would cause a refusal.
    summary["passed"] = (summary["passed"] and held == 0 and not failed and not results.problems
                         and summary["capacity_refusals"] == 0)
    return summary


def overload(sampler, key, method="stream", impatient=False):
    results, extra_results = Results(), Results()
    clients = begin_load(method, results, key)
    time.sleep(BEFORE_OVERLOAD)
    began = time.monotonic()
    # Impatient ones ask again every second whatever wait is stated, which is worse than any real client.
    extra = [client for index in range(4) for client in open_share(("stream", "poll"), extra_results, key, impatient=True)]
    for client in extra:
        client.receive(impatient=impatient)
    print(f"overload: 8 more clients for {OVERLOAD} s", flush=True)
    time.sleep(OVERLOAD)
    stopped = time.monotonic()
    for client in extra:
        client.stop.set()

    recovered, period = None, 0
    good, windows = 0, []
    while recovered is None and period * RECOVERY_PERIOD < RECOVERY_LIMIT:
        start = stopped + period * RECOVERY_PERIOD
        end = start + RECOVERY_PERIOD
        results.wait_for_answers(start, end)
        window = summarise(results, start, end)
        ok = complete(window) and window["ping"]["p95_ms"] <= REQUEST_LIMIT_MS
        windows.append({"ok": ok} | {kind: window[kind] for kind in ORDINARY})
        good = good + 1 if ok else 0
        period += 1
        if good == RECOVERY_NEEDED:
            recovered = (period - RECOVERY_NEEDED) * RECOVERY_PERIOD
    peak = sampler.peak(began, stopped)
    during = summarise(results, began, stopped)
    before = summarise(results, began - BEFORE_OVERLOAD, began)
    problems = list(results.problems)
    for client in clients + extra:
        client.finish()
    return {"clients_already_connected_by": method, "extra_clients": "ask again every second" if impatient else "wait as told",
            "recovery_periods": windows, "before": before, "during": during, "peak": peak, "problems": problems,
            "refused_connections": extra_results.capacity_refusals, "recovery_seconds": recovered,
            "within_provisional_target": recovered is not None and recovered <= PROVISIONAL_RECOVERY,
            "passed": recovered is not None and extra_results.capacity_refusals > 0 and peak["held_connections"] <= PLACES}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trial", action="store_true", help="a run of about a minute that checks this script; it is not evidence")
    parser.add_argument("--only", choices=PARTS)
    options = parser.parse_args()

    global TLS, MINUTES, WARM_UP, OVERLOAD, BEFORE_OVERLOAD, DIRECT_MINUTES, CHECK_IN_EVERY
    if options.trial:
        MINUTES, WARM_UP, OVERLOAD, BEFORE_OVERLOAD, DIRECT_MINUTES, CHECK_IN_EVERY = 0.25, 3, 10, 5, 0.25, 5
    TLS = ssl.create_default_context(cafile=str(STATE / "ca.pem"))
    key, sampler = load_key(), Sampler()
    report = {"started": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "profile": "confirmed_setup_held"}
    try:
        for method in ("stream", "poll"):
            if options.only in (None, method):
                report[method] = measure(method, sampler, key, MINUTES)
                print(json.dumps({method: report[method]}, indent=2), flush=True)
        for name, (method, impatient) in OVERLOADS.items():
            if options.only in (None, name):
                report[name] = overload(sampler, key, method, impatient)
                print(json.dumps({name: report[name]}, indent=2), flush=True)
        if options.only in (None, "stepped-back"):
            report["stepped-back"] = stepped_back(sampler, key)
            print(json.dumps({"stepped-back": report["stepped-back"]}, indent=2), flush=True)
    finally:
        sampler.close()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    name = "load.json" if options.only is None and not options.trial else "load-trial.json"
    (OUTPUT / name).write_text(json.dumps(report, indent=2) + "\n")

    parts = [report[name] for name in PARTS if name in report]
    passed = all(part["passed"] for part in parts)
    if not all(report[name]["within_provisional_target"] for name in OVERLOADS if name in report):
        print("The provisional 60-second recovery target was missed. This is reported and does not fail the run.")
    print("PASS" if passed else "FAIL")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
