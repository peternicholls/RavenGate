#!/usr/bin/env python3
"""Build and verify the RavenGate beta distribution using an explicit file allowlist."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tarfile
import tempfile
import unicodedata

ARCHIVE = "ravengate-local-ci.tar.gz"
MAX_BYTES = 2 * 1024**3
MAX_FILES = 100_000
MANIFEST = "SHA256SUMS"
RUNTIME_DIRS = (
    "backend/storage/app/private", "backend/storage/app/public",
    "backend/storage/framework/cache/data", "backend/storage/framework/sessions",
    "backend/storage/framework/views", "backend/storage/logs", "backend/bootstrap/cache",
)
BACKEND_DIRS = (
    "app", "config", "database/migrations", "public", "resources/views", "routes",
)
HOSTED = (
    ".env.example", "apache.htaccess", "check-config.php", "front-controller.php",
    "nginx.conf.template", "php.ini", "render-nginx.php",
)
IDENTITY = (
    ".terraform.lock.hcl", "README.md", "login.js", "main.tf", "outputs.tf",
    "registration.js", "variables.tf", "versions.tf",
)
SCRIPTS = ("beta-host-check.sh", "beta-host-configure.sh", "beta-host-install.sh")
REQUIRED = (
    "BETA.md", "LICENSE", "backend/artisan", "backend/composer.json", "backend/composer.lock",
    "backend/vendor/autoload.php", "backend/bootstrap/app.php", "backend/bootstrap/providers.php",
    "backend/database/migrations/2026_12_23_000001_create_signaling_tables.php",
    "backend/database/migrations/2026_12_26_000001_extend_beta_share_lifecycle.php",
    "backend/database/migrations/2026_12_26_000002_bound_session_retention.php",
    "backend/public/index.php", "backend/routes/web.php", "backend/routes/beta.php",
    "backend/routes/signaling.php", "backend/app/Identity/OidcClient.php",
    "shared/signaling-protocol.json",
    "frontend/build/index.html", "frontend/build/200.html", "frontend/build/app.html",
    "frontend/build/login.html", "frontend/build/join.html", "frontend/build/help.html",
    "frontend/build/privacy.html", "frontend/build/test-network.html", "frontend/build/support.html",
    "frontend/build/technical.html", "frontend/build/verify.html", "frontend/build/licenses/figtree.txt",
    "frontend/build/licenses/noble-hashes.txt", "frontend/build/licenses/client-zip.txt", "frontend/build/sign-in/apple.png",
    "frontend/build/sign-in/google.png",
    "deploy/hosted/.env.example", "deploy/identity-managed/.terraform.lock.hcl",
    "Devdocs/runbooks/beta-runtime.md", "Devdocs/runbooks/signaling.md",
    "Devdocs/adr/011-privacy.md", *(f"scripts/{name}" for name in SCRIPTS),
)
SECRET = re.compile(
    rb"AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9_]{20,}|sk_live_[A-Za-z0-9]{16,}"
    rb"|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"
)
TEST_PAGE = re.compile(rb"RAVENGATE-SIGNALING-TEST-PAGE|Signaling test page|dev/signaling")


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def valid_name(name: str) -> bool:
    if not name or "\\" in name or "\n" in name or "\r" in name or "\x00" in name:
        return False
    parts = name.split("/")
    return all(part not in ("", ".", "..") and ":" not in part
               and not any(ord(c) < 32 or ord(c) == 127 for c in part)
               for part in parts) and not PurePosixPath(name).is_absolute()


def ignored(path: Path) -> bool:
    return any(part in (".git", ".DS_Store", "__MACOSX", ".svn") or part.startswith("._")
               for part in path.parts)


def copy_file(source: Path, target: Path) -> None:
    if source.is_symlink() or not source.is_file():
        raise ValueError(f"Missing or unsafe source file: {source}")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
    target.chmod(0o755 if source.stat().st_mode & 0o111 else 0o644)


def copy_tree(source: Path, target: Path) -> None:
    if source.is_symlink() or not source.is_dir():
        raise ValueError(f"Missing or unsafe source directory: {source}")
    for item in sorted(source.rglob("*")):
        relative = item.relative_to(source)
        if ignored(relative) or any(part.startswith(".") for part in relative.parts):
            continue
        if item.is_symlink():
            raise ValueError(f"Source symlink is not allowed: {relative}")
        if item.is_file():
            if item.name in ("auth.json", "credentials.json") or item.suffix.lower() in (
                ".pem", ".key", ".p12", ".pfx", ".tfstate", ".sqlite", ".log", ".map"
            ) or item.name.startswith(".env"):
                raise ValueError(f"Unexpected runtime file: {relative}")
            copy_file(item, target / relative)
        elif not item.is_dir():
            raise ValueError(f"Special source file is not allowed: {relative}")


def composer_install(stage: Path, scratch: Path) -> None:
    version = subprocess.check_output(
        ["php", "-r", "echo PHP_VERSION_ID;"], text=True
    )
    if int(version) < 80401:
        raise ValueError("Building the beta requires PHP 8.4.1 or later.")
    composer = shutil.which("composer")
    if not composer:
        raise ValueError("Composer is required to package the backend.")
    # Isolate Composer configuration and credentials. Share only the package cache.
    home = scratch / "composer-home"
    home.mkdir(mode=0o700)
    cache = Path.home() / ("Library/Caches/composer" if os.uname().sysname == "Darwin" else ".cache/composer")
    env = {name: os.environ[name] for name in ("PATH", "HOME", "TMPDIR", "LANG", "LC_ALL")
           if name in os.environ}
    env.update(COMPOSER_HOME=str(home), COMPOSER_CACHE_DIR=str(cache))
    subprocess.run(
        [composer, "install", "--no-dev", "--prefer-dist", "--no-scripts", "--no-plugins",
         "--no-interaction", "--no-progress", "--optimize-autoloader"],
        cwd=stage / "backend", env=env, check=True,
    )
    subprocess.run([composer, "check-platform-reqs", "--no-dev", "--no-plugins"],
                   cwd=stage / "backend", env=env, check=True)


def stage_files(root: Path, stage: Path, scratch: Path) -> None:
    for file in ("BETA.md", "LICENSE", "backend/artisan", "backend/composer.json",
                 "backend/composer.lock", "backend/bootstrap/app.php", "backend/bootstrap/providers.php",
                 "shared/signaling-protocol.json", "Devdocs/runbooks/beta-runtime.md",
                 "Devdocs/runbooks/signaling.md", "Devdocs/adr/011-privacy.md"):
        copy_file(root / file, stage / file)
    for directory in BACKEND_DIRS:
        copy_tree(root / "backend" / directory, stage / "backend" / directory)
    copy_tree(root / "frontend/build", stage / "frontend/build")
    for name in HOSTED:
        copy_file(root / "deploy/hosted" / name, stage / "deploy/hosted" / name)
    template = (stage / "deploy/hosted/.env.example").read_text(encoding="utf-8")
    blank = ("APP_KEY", "DB_USERNAME", "DB_PASSWORD", "SIGNALING_HASH_KEY",
             "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "BETA_ALLOWED_EMAILS")
    for name in blank:
        if not re.search(rf"^{name}=$", template, re.MULTILINE):
            raise ValueError(f"Hosted template must leave {name} blank.")
    for name in IDENTITY:
        copy_file(root / "deploy/identity-managed" / name, stage / "deploy/identity-managed" / name)
    for name in SCRIPTS:
        copy_file(root / "scripts" / name, stage / "scripts" / name)
    for directory in RUNTIME_DIRS:
        (stage / directory).mkdir(parents=True, exist_ok=True)
    for file in REQUIRED:
        if not (stage / file).is_file() and file != "backend/vendor/autoload.php":
            raise ValueError(f"Required package file missing: {file}")
    for file in (stage / "frontend/build").rglob("*"):
        if file.is_file() and TEST_PAGE.search(file.read_bytes()):
            raise ValueError(f"Test page marker found in static website: {file.relative_to(stage)}")
    for file in stage.rglob("*"):
        if file.is_file() and SECRET.search(file.read_bytes()):
            raise ValueError(f"Credential-like content found in package source: {file.relative_to(stage)}")
    composer_install(stage, scratch)
    # Composer can add documentation and examples containing sample key material.
    # Distribution integrity still covers every installed vendor file.
    for file in stage.rglob("*"):
        if file.is_symlink() or not (file.is_file() or file.is_dir()):
            raise ValueError(f"Unsafe file in package: {file.relative_to(stage)}")
        if file.is_file() and ignored(file.relative_to(stage)):
            raise ValueError(f"Filesystem metadata in package: {file.relative_to(stage)}")


def write_archive(stage: Path, archive: Path) -> None:
    files = sorted(file for file in stage.rglob("*") if file.is_file())
    if len(files) > MAX_FILES:
        raise ValueError("Package has too many files.")
    manifest = "".join(f"{digest(file)}  {file.relative_to(stage).as_posix()}\n" for file in files)
    (stage / MANIFEST).write_text(manifest, encoding="utf-8")
    with archive.open("wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w|", format=tarfile.PAX_FORMAT) as bundle:
                for path in sorted(stage.rglob("*")):
                    name = path.relative_to(stage).as_posix()
                    if not valid_name(name) or path.is_symlink():
                        raise ValueError(f"Unsafe package path: {name}")
                    info = tarfile.TarInfo(name)
                    info.uid = info.gid = 0
                    info.mtime = 0
                    info.uname = info.gname = ""
                    if path.is_dir():
                        info.type = tarfile.DIRTYPE
                        info.mode = 0o755
                        bundle.addfile(info)
                    else:
                        info.mode = 0o755 if path.stat().st_mode & 0o111 else 0o644
                        info.size = path.stat().st_size
                        with path.open("rb") as content:
                            bundle.addfile(info, content)


def verify_manifest(directory: Path) -> None:
    manifest = directory / MANIFEST
    if not manifest.is_file() or manifest.is_symlink():
        raise ValueError("Missing package file manifest.")
    expected: dict[str, str] = {}
    for line in manifest.read_text(encoding="utf-8").splitlines():
        match = re.fullmatch(r"([0-9a-f]{64})  (.+)", line)
        if not match or not valid_name(match[2]) or match[2] in expected or match[2] == MANIFEST:
            raise ValueError("Invalid package file manifest.")
        expected[match[2]] = match[1]
    actual = {path.relative_to(directory).as_posix(): path for path in directory.rglob("*") if path.is_file()}
    actual.pop(MANIFEST, None)
    if any(path.is_symlink() for path in directory.rglob("*")):
        raise ValueError("Package contains a symbolic link.")
    if set(actual) != set(expected):
        raise ValueError("Package file inventory does not match its manifest.")
    for name, path in actual.items():
        if digest(path) != expected[name]:
            raise ValueError(f"Package file integrity failure: {name}")
    for name in REQUIRED:
        if name not in expected:
            raise ValueError(f"Required package file missing: {name}")


def extract_archive(archive: Path, destination: Path, sidecar: Path | None = None) -> None:
    sidecar = sidecar or archive.with_name(archive.name + ".sha256")
    if archive.is_symlink() or sidecar.is_symlink() or not sidecar.is_file():
        raise ValueError("Missing archive SHA256 sidecar.")
    expected = re.fullmatch(r"([0-9a-f]{64})  ([^\n]+)\n?", sidecar.read_text(encoding="ascii"))
    if not expected or expected[2] != archive.name or digest(archive) != expected[1]:
        raise ValueError("Archive SHA256 mismatch.")
    if destination.is_symlink() or (destination.exists() and (not destination.is_dir() or any(destination.iterdir()))):
        raise ValueError("Extraction destination must be empty.")
    # tarfile stops at the tar end markers before it necessarily reads the
    # gzip footer. Consume it separately to validate its CRC and length.
    uncompressed = 0
    with gzip.open(archive, "rb") as compressed:
        while chunk := compressed.read(1024 * 1024):
            uncompressed += len(chunk)
            if uncompressed > MAX_BYTES + MAX_FILES * 2048:
                raise ValueError("Archive exceeds the package size limit.")
    destination.mkdir(parents=True, exist_ok=True)
    seen: set[str] = set()
    portable_names: set[str] = set()
    total = 0
    with tarfile.open(archive, "r:gz") as bundle:
        for member in bundle:
            name = member.name
            portable = unicodedata.normalize("NFC", name).casefold()
            if not valid_name(name) or portable in portable_names or member.type not in (
                tarfile.REGTYPE, tarfile.AREGTYPE, tarfile.DIRTYPE
            ):
                raise ValueError("Unsafe or duplicate archive member.")
            if len(seen) >= MAX_FILES or member.size < 0:
                raise ValueError("Archive exceeds the package limits.")
            seen.add(name)
            portable_names.add(portable)
            total += member.size
            if total > MAX_BYTES:
                raise ValueError("Archive exceeds the package size limit.")
            target = destination.joinpath(*name.split("/"))
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
                target.chmod(0o755)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                source = bundle.extractfile(member)
                if source is None:
                    raise ValueError("Cannot read archive member.")
                with source, target.open("xb") as output:
                    shutil.copyfileobj(source, output)
                target.chmod(0o755 if member.mode & 0o111 else 0o644)
    verify_manifest(destination)


def build(root: Path, output: Path) -> Path:
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ravengate-package-", dir=output) as temp:
        scratch = Path(temp)
        stage = scratch / "stage"
        stage.mkdir()
        stage_files(root, stage, scratch)
        archive = scratch / ARCHIVE
        write_archive(stage, archive)
        sidecar = scratch / (ARCHIVE + ".sha256")
        sidecar.write_text(f"{digest(archive)}  {ARCHIVE}\n", encoding="ascii")
        # Verify the exact final bytes before replacing any previous artifact.
        with tempfile.TemporaryDirectory(prefix="verify-", dir=scratch) as verify:
            extract_archive(archive, Path(verify), sidecar)
        os.replace(archive, output / ARCHIVE)
        os.replace(sidecar, output / (ARCHIVE + ".sha256"))
    return output / ARCHIVE


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("build")
    create.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    create.add_argument("--output-dir", type=Path)
    verify = commands.add_parser("verify")
    verify.add_argument("archive", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "build":
            root = args.root.resolve()
            output = (args.output_dir or root / ".artifacts/local-ci").resolve()
            print(f"Package ready: {build(root, output)}")
        else:
            with tempfile.TemporaryDirectory(prefix="ravengate-verify-") as temporary:
                extract_archive(args.archive.absolute(), Path(temporary))
            print("Package integrity and inventory verified.")
    except (EOFError, OSError, ValueError, tarfile.TarError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Package failed: {error}\n")


if __name__ == "__main__":
    main()
