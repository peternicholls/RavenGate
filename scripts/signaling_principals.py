#!/usr/bin/env python3
"""Signs test principals for the local acceptance environment. They work nowhere else."""

import base64
import hashlib
import hmac
import json
import sys
import time
import uuid
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parent.parent / ".artifacts/acceptance/acceptance.env"


def load_key() -> str:
    for line in ENV_FILE.read_text().splitlines():
        name, _, value = line.partition("=")
        if name == "SIGNALING_TEST_PRINCIPAL_KEY":
            return value
    raise SystemExit("The test principal key is missing. Run scripts/acceptance-local.sh up.")


def _encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def sign(key: str, subject: str, share: str, role: str, hours: float = 8) -> str:
    """Returns the principal without its Bearer prefix."""
    now = int(time.time() * 1000)
    body = _encode(json.dumps({
        "issuer": "https://issuer.test",
        "subject": subject,
        "session_expiry": now + int(hours * 3_600_000),
        "authenticated_at": now,
        "share_id": share,
        "role": role,
    }).encode())
    return f"{body}.{_encode(hmac.new(key.encode(), body.encode(), hashlib.sha256).digest())}"


if __name__ == "__main__":
    signing_key, new_share = load_key(), str(uuid.uuid4())
    method = "&method=poll" if "poll" in sys.argv[1:] else ""
    for name, name_role in (("ann", "sender"), ("bob", "receiver")):
        print(f"{name_role}: https://localhost:8443/dev/signaling#principal={sign(signing_key, name, new_share, name_role)}{method}")
