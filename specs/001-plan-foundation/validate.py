#!/usr/bin/env python3
"""Read-only validator for the planned Sprint 1 requirements trace CSVs.

Owner first-pass inventory: Devdocs/Sprint01/obligations.csv
Implementation trace: Devdocs/Sprint01/trace.csv
"""

import argparse
import csv
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REQ = ROOT / "Devdocs/REQUIREMENTS.md"
OBLIGATIONS = ROOT / "Devdocs/Sprint01/obligations.csv"
TRACE = ROOT / "Devdocs/Sprint01/trace.csv"
ID_RE = re.compile(r"^\|\s*([A-Z]+-[A-Z0-9]+-\d{3})\s*\|")
FIELDS = (
    "obligation_id",
    "source",
    "disposition",
    "reason",
    "owner",
    "phase",
    "sprint",
    "acceptance",
    "release",
)
TRACE_FIELDS = FIELDS + ("requirement_ids",)


def read_csv(path, fields):
    with path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != list(fields):
            raise ValueError(f"{path}: header must be {','.join(fields)}")
        rows = list(reader)
    for n, row in enumerate(rows, 2):
        if None in row or any(v is None for v in row.values()):
            raise ValueError(f"{path}:{n}: malformed row")
    return rows


SPRINTS = {
    "001": {"1"}, "002": {"2", "3"}, "003": {"4", "5"},
    "004": {"6", "7"}, "005": {"8", "9"}, "006": {"10", "11"},
    "007": {"VG", "12"}, "008": {"13"}, "All": {"All"},
}


def validate(requirements, obligations, trace):
    errors = []

    def unique(rows, key, label):
        seen = set()
        for row in rows:
            value = row[key].strip()
            if not value:
                errors.append(f"{label}: blank {key}")
            elif value in seen:
                errors.append(f"{label}: duplicate {key} {value}")
            seen.add(value)
        return seen

    ids = unique([{"id": x} for x in requirements], "id", "requirements")
    oid = unique(obligations, "obligation_id", "obligations")
    tid = unique(trace, "obligation_id", "trace")
    if oid != tid:
        for x in sorted(oid - tid):
            errors.append(f"missing trace row for {x}")
        for x in sorted(tid - oid):
            errors.append(f"orphan trace row {x}")
    if not ids or not oid:
        errors.append("empty source inventory")
    inventory = {r["obligation_id"]: r for r in obligations}
    mapped = set()
    for row in obligations:
        if not row["source"].strip():
            errors.append(f"{row['obligation_id']}: missing source")
    for row in trace:
        key = row["obligation_id"]
        if key in inventory and any(row[f] != inventory[key][f] for f in FIELDS):
            errors.append(f"{key}: conflicting first-pass record")
        for field in FIELDS:
            if field != "reason" and not row[field].strip():
                errors.append(f"{key}: missing {field}")
        if row["disposition"] not in {"mapped", "excluded", "deferred"}:
            errors.append(f"{key}: invalid disposition")
        phases = row["phase"].split("/")
        windows = set(row["sprint"].split("/"))
        allowed = [SPRINTS.get(phase, set()) for phase in phases]
        if windows - set.union(*allowed) or any(not windows & group for group in allowed):
            errors.append(f"{key}: sprint outside phase schedule")
        refs = [x.strip() for x in row["requirement_ids"].split(";") if x.strip()]
        if row["disposition"] == "mapped" and not refs:
            errors.append(f"{key}: mapped without requirement_ids")
        if row["disposition"] != "mapped" and not row["reason"].strip():
            errors.append(f"{key}: disposition needs reason")
        if len(refs) != len(set(refs)):
            errors.append(f"{key}: duplicate reference")
        for ref in refs:
            if ref not in ids:
                errors.append(f"{key}: orphan requirement {ref}")
            mapped.add(ref)
    for req in sorted(ids - mapped):
        errors.append(f"unmapped requirement {req}")
    return errors


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--inventory", action="store_true", help="print current requirement IDs only"
    )
    ap.add_argument("--self-test", action="store_true", help="run negative fixtures")
    args = ap.parse_args()
    req = []
    for line in REQ.read_text(encoding="utf-8").splitlines():
        m = ID_RE.match(line)
        if m:
            req.append(m.group(1))
    if args.inventory:
        print("\n".join(req))
        return 0
    if args.self_test:
        valid = [
            {
                "obligation_id": "O1",
                "source": "PRD §1",
                "disposition": "mapped",
                "reason": "",
                "owner": "x",
                "phase": "001",
                "sprint": "1",
                "acceptance": "check",
                "release": "v1",
            }
        ]
        tr = [dict(valid[0], requirement_ids=req[0])]
        assert not validate(req[:1], valid, tr)
        wrong = dict(tr[0], phase="003", sprint="3")
        assert any("outside phase" in e for e in validate(req[:1], [wrong], [wrong]))
        for field in ("sprint", "phase", "owner", "acceptance", "release"):
            changed = dict(tr[0], **{field: ""})
            issues = validate(req[:1], valid, [changed])
            assert any("conflicting" in e for e in issues)
            assert any("missing " + field in e for e in issues)
        assert validate(req[:1], valid, [dict(tr[0], requirement_ids="")])
        bad = tr + [dict(tr[0])]
        assert validate(req, valid, bad), "duplicate trace fixture should fail"
        assert any("duplicate obligation_id" in x for x in validate(req, valid, bad))
        assert any("missing trace row" in x for x in validate(req, valid, []))
        assert any(
            "orphan requirement" in x
            for x in validate(req, valid, [dict(tr[0], requirement_ids="NOPE-001")])
        )
        print(
            "PASS: positive, conflicting, empty, duplicate, missing-row and orphan-reference negative fixtures"
        )
        return 0
    try:
        obligations = read_csv(OBLIGATIONS, FIELDS)
        errors = validate(req, obligations, read_csv(TRACE, TRACE_FIELDS))
    except (OSError, ValueError) as e:
        print(e, file=sys.stderr)
        return 2
    if errors:
        print("FAIL\n" + "\n".join("- " + e for e in errors))
        return 1
    print(
        f"PASS: {len(req)} requirements, {len(obligations)} obligations and trace rows reconciled"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
