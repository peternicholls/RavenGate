#!/usr/bin/env python3
"""Rehearse package promotion and failure rollback entirely in a temporary directory."""

from __future__ import annotations

import argparse
import hashlib
import io
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile

from beta_package import extract_archive, verify_manifest


def checksum_sidecar(archive: Path) -> None:
    with archive.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    archive.with_name(archive.name + ".sha256").write_text(f"{digest}  {archive.name}\n")


def expect_rejection(archive: Path, destination: Path) -> None:
    try:
        extract_archive(archive, destination)
    except (ValueError, tarfile.TarError, OSError, EOFError):
        return
    raise RuntimeError("An invalid archive was accepted.")


def check_runtime(root: Path) -> None:
    for relative in ("frontend/build/index.html", "frontend/build/200.html",
                     "backend/database/migrations", "backend/vendor/autoload.php"):
        if not (root / relative).exists():
            raise RuntimeError(f"Runtime file missing: {relative}")
    # Laravel may generate bootstrap caches on first boot. Test a disposable
    # runtime copy so the pristine package inventory remains verifiable.
    with tempfile.TemporaryDirectory(prefix="ravengate-boot-") as temporary:
        copy = Path(temporary) / "runtime"
        shutil.copytree(root / "backend", copy / "backend")
        shutil.copytree(root / "shared", copy / "shared")
        result = subprocess.run(["php", "artisan", "--version"], cwd=copy / "backend",
                                text=True, capture_output=True, check=True)
        if "Laravel Framework" not in result.stdout:
            raise RuntimeError("Laravel did not boot in the installed package.")


def rehearse(archive: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="ravengate-rehearsal-") as temporary:
        root = Path(temporary)
        live, staged, backup = (root / name for name in ("live", "staged", "previous"))
        extract_archive(archive, live)
        check_runtime(live)

        broken = root / "truncated.tar.gz"
        with archive.open("rb") as source, broken.open("wb") as destination:
            remaining = max(0, archive.stat().st_size - 40)
            while remaining:
                chunk = source.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                destination.write(chunk)
                remaining -= len(chunk)
        checksum_sidecar(broken)
        expect_rejection(broken, root / "broken")
        verify_manifest(live)

        unsafe = root / "unsafe.tar.gz"
        with tarfile.open(unsafe, "w:gz") as bundle:
            entry = tarfile.TarInfo("../outside")
            entry.size = 4
            bundle.addfile(entry, io.BytesIO(b"test"))
        checksum_sidecar(unsafe)
        expect_rejection(unsafe, root / "unsafe")
        if (root / "outside").exists():
            raise RuntimeError("Archive traversal escaped the extraction directory.")

        linked = root / "linked.tar.gz"
        with tarfile.open(linked, "w:gz") as bundle:
            entry = tarfile.TarInfo("linked")
            entry.type = tarfile.SYMTYPE
            entry.linkname = "../outside"
            bundle.addfile(entry)
        checksum_sidecar(linked)
        expect_rejection(linked, root / "linked")

        extract_archive(archive, staged)
        live.rename(backup)
        staged.rename(live)
        verify_manifest(live)
        check_runtime(live)
        # Simulate an unhealthy promotion. Restore the previous complete tree.
        (live / "frontend/build/index.html").unlink()
        try:
            check_runtime(live)
        except RuntimeError:
            live.rename(root / "failed")
            backup.rename(live)
        else:
            raise RuntimeError("An unhealthy promotion passed the health check.")
        verify_manifest(live)
        check_runtime(live)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    try:
        rehearse(args.archive.absolute())
    except (OSError, ValueError, RuntimeError, tarfile.TarError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Rehearsal failed: {error}\n")
    print("PASS: verified install and PHP boot, rejected corrupt/traversal/link archives, and restored the previous package.")


if __name__ == "__main__":
    main()
