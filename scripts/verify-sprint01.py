"""Verify the local Sprint 01 candidate from the checkout root. Never sign it."""
import csv
import re
import subprocess
from hashlib import sha256
from pathlib import Path

root = Path.cwd()
sprint = Path("Devdocs/Sprint01")
manifest = sprint / "manifest.md"
reviews = sprint / "reviews.md"


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def rows(name):
    with (sprint / (name + ".csv")).open(encoding="utf8", newline="") as f:
        result = list(csv.DictReader(f))
    require(all(None not in r and None not in r.values() for r in result), name)
    return result


def audit():
    baseline = (sprint / "baseline.md").read_text()
    for p in ("Devdocs/PRD.md", "Devdocs/REQUIREMENTS.md", "Devdocs/SPRINT-PLAN.md",
              ".specify/memory/constitution.md"):
        require(sha256(Path(p).read_bytes()).hexdigest() in baseline, p)
    threats = set(re.findall(r"^\| (T\d+) ", (sprint / "threats.md").read_text(), re.M))
    controls = rows("controls")
    refs = {r["requirement_ids"] for r in rows("trace")}
    covered = set()
    for r in controls:
        require(all(r.values()) and set(r["requirement_ids"].split(";")) <= refs, r["control_id"])
        covered.update(r["threat_ids"].split(";"))
    require(covered == threats and len(threats) == 11, "Threat coverage")
    checks = rows("applicability")
    require(len(checks) == 64 and all(all(r.values()) for r in checks)
            and {r["check_id"] for r in checks} == {f"CHK{i:03}" for i in range(1,65)}, "Checklist")
    risks = rows("risks")
    require(len({r["risk_id"] for r in risks}) == len(risks) == 13, "Risk IDs")
    for i, r in enumerate(risks, 1):
        require(all(r.values()) and int(r["rank"]) == i and (r["top_ten"] == "Yes") == (i <= 10)
                and all(Path(p.strip()).is_file() for p in r["evidence"].split(";")), r["risk_id"])
    print(len(controls), "controls, 11 threats, 64 checklist items, 13 risks")


def inventory():
    names = subprocess.check_output(["git", "ls-files", "-z", "--cached", "--others",
        "--exclude-standard", "--", "Devdocs", "specs", ".specify/memory/constitution.md",
        "backend", "frontend", "experiments", "scripts", ".gitignore"]).split(b"\0")[:-1]
    require(len(names) == len(set(names)), "Duplicate inventory path")
    for raw in sorted(names):
        p = Path(raw.decode())
        if p in (manifest, reviews):
            continue
        require(not re.search(rb"[\t\r\n]", raw) and p.resolve() == root / p
                and p.is_file(), f"Invalid input {p}")
        data = p.read_bytes()
        if p.suffix == ".md":
            for link in re.findall(r"\]\(([^)]+)\)", data.decode()):
                if ":" in link:
                    continue
                name, _, anchor = link.partition("#")
                target = p.parent / name if name else p
                require(target.exists(), f"{p} -> {link}")
                if anchor:
                    headings = re.findall(r"^#+ (.+)$", target.read_text(), re.M)
                    require(anchor in {re.sub(r"[^\w -]", "", h.lower()).replace(" ", "-")
                                       for h in headings}, f"{p} -> {anchor}")
        if sprint / "evidence" in p.parents:
            require(not re.search(rb"(?im)^(?:a=candidate:|v=0$|m=application )|"
                rb"\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b|localhost:\d+|Bearer [\w.-]{12,}|"
                rb"-----BEGIN .*PRIVATE KEY|(?:token|secret|password)=[^\s]+", data), f"Inspect {p}")
        yield f"{p}\t{len(data)}\t{sha256(data).hexdigest()}\n"


if __name__ == "__main__":
    audit()
    current = manifest.read_bytes()
    header, divider, _ = current.partition(b"```tsv\n")
    head = subprocess.check_output(["git", "rev-parse", "HEAD"]).strip()
    require(divider and b"Source revision `" + head + b"`" in header, "Check source revision")
    lines = list(inventory())
    expected = header + divider + "".join(lines).encode() + b"```\n"
    require(current == expected, "Inventory changed. Re-audit and freeze before review.")
    digest = sha256(current).hexdigest()
    require(digest in reviews.read_text(), "Review log does not reference this manifest")
    print(len(lines), "inputs match. Compare owner decision separately.", digest)
