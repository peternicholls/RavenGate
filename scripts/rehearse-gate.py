"""Synthetic SC-005 decision cases only. Never approves a real package."""
import csv
from hashlib import sha256
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "Devdocs/Sprint01"
with (root / "phase002.csv").open(encoding="utf8", newline="") as stream:
    rows = list(csv.DictReader(stream))
ids = [f"S{s}-D{d}" for s in (2, 3) for d in range(1, 6)]
if [r["id"] for r in rows] != ids or any(
    None in r or not all(r.values()) or int(r["hours"]) <= 0
    or (i and r["dependency"] != ids[i-1]) for i, r in enumerate(rows)
):
    raise ValueError("Check row fields and execution order")
print("Sprint hours", [sum(int(r["hours"]) for r in rows if r["id"].startswith(s))
                       for s in ("S2", "S3")])

records = ("pins", "adoption", "trace", "adrs", "studies", "risk", "ci",
           "capacity", "roadmap", "backlog", "manifest", "reviews")
roles = ("engineering", "product", "security", "capacity and sequence")
source = b"synthetic evidence"


def freeze(data):
    return f"revision sample\ninput\t{len(data)}\t{sha256(data).hexdigest()}\n".encode()


manifest = freeze(source)
identity = sha256(manifest).hexdigest()
accepted = dict.fromkeys(roles, ("sample-owner", "2026-12-22", identity, "accept"))


def decide(present=set(records), data=source, inventory=manifest, reviews=accepted,
           failed=None, unowned=False, ready=ids, later_gap=None):
    if set(records) - present or failed or unowned or ready != ids:
        return "HOLD"
    if later_gap is not None:
        required = {"owner", "evidence", "consequence", "deadline", "test"}
        if any(not later_gap.get(key) for key in required):
            return "HOLD"
    if freeze(data) != inventory:
        return "HOLD"
    digest = sha256(inventory).hexdigest()
    for role in roles:
        if reviews.get(role) != ("sample-owner", "2026-12-22", digest, "accept"):
            return "HOLD"
    return "READY"


def check(label, expected="HOLD", **options):
    actual = decide(**options)
    if actual != expected:
        raise ValueError((label, expected, actual))
    print(label, actual)


check("complete", "READY")
for index, record in enumerate(records, 1):
    check(f"G{index} missing {record}", present=set(records) - {record})
for role in roles:
    check("missing " + role, reviews={k: v for k, v in accepted.items() if k != role})
check("rejected", reviews={**accepted, "product": (*accepted["product"][:3], "reject")})
check("changed input", data=b"changed")
check("changed manifest", inventory=manifest + b" ")
check("old approvals after refreeze", data=b"new", inventory=freeze(b"new"))
check("failed H1 with all approvals", failed="H1")
check("unowned deferral", unowned=True)
check("incomplete backlog", ready=ids[:-1])

gap = dict(owner="sample-owner", evidence="local H1", consequence="deployment held",
           deadline="deployment preparation", test="repeat target H1")
check("documented later gate", "READY", later_gap=gap)
check("missing clearing test", later_gap={**gap, "test": ""})
check("local H1 failure despite deferral", failed="local H1", later_gap=gap)
