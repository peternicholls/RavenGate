#!/usr/bin/env python3
"""Serve an extracted beta distribution with a disposable local web, DB and identity stack."""

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import uuid

from beta_package import digest, extract_archive

ROOT = Path(__file__).resolve().parents[1]
PROFILE = "ravengate-beta-host-rehearsal"


def prepare(release: Path, project: str) -> None:
    # All production files, including the PHP vendor tree and rendered pages,
    # must come from the verified extraction. Only the test harness is copied.
    def fixture(relative: str, *, scoped: bool = False):
        dest = release / relative
        if dest.exists() or dest.is_symlink():
            raise RuntimeError("A fixture would overwrite a packaged file.")
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / relative, dest)
        if scoped:
            source = dest.read_text()
            if PROFILE not in source:
                raise RuntimeError("Unknown test project configuration.")
            dest.write_text(source.replace(PROFILE, project))

    for file in ("scripts/beta-local.sh", "scripts/beta-host-rehearse.sh", "deploy/hosted/rehearsal.compose.yaml"):
        fixture(file, scoped=True)
    for file in ("frontend/package.json", "frontend/package-lock.json", "frontend/tsconfig.json",
                 "frontend/beta.config.ts", "deploy/php/php.ini", "deploy/php/php-fpm.conf", "deploy/php/entrypoint.sh"):
        fixture(file)
    for directory in ("frontend/beta", "deploy/local"):
        shutil.copytree(ROOT / directory, release / directory,
                        ignore=shutil.ignore_patterns(".*", "*.pem", "*.key", "__pycache__"))
    modules = ROOT / "frontend/node_modules"
    if not (modules / "playwright/index.mjs").is_file():
        raise RuntimeError("Install the locked test dependencies in frontend first.")
    (release / "frontend/node_modules").symlink_to(modules, target_is_directory=True)

    # Reuse only the pinned PHP runtime setup. No Composer download, no
    # application source from the checkout and no synthetic secrets in the image.
    base, boundary, _ = (ROOT / "deploy/php/Dockerfile").read_text().partition("COPY shared /var/www/shared")
    if not boundary or "WORKDIR /var/www/html" not in base:
        raise RuntimeError("Unknown PHP runtime recipe.")
    (release / ".dockerignore").write_text("**\n!backend/\n!backend/**\n!shared/\n!shared/**\n!deploy/\n!deploy/php/\n!deploy/php/**\n")
    (release / "deploy/php/Dockerfile").write_text(base + """COPY shared /var/www/shared
COPY backend /var/www/html
RUN chown -R www-data:www-data storage bootstrap/cache
ENTRYPOINT ["ravengate-entrypoint"]
CMD ["php-fpm"]
""")


def check(archive: Path) -> None:
    project = "rg-archive-" + uuid.uuid4().hex[:12]
    parent = ROOT / ".artifacts"
    parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="archive-web-", dir=parent) as tmp:
        release = Path(tmp) / "release"
        extract_archive(archive, release)
        prepare(release, project)
        print("Verified archive", digest(archive), flush=True)
        # Do not inherit an operator's site, database, credentials or Compose overrides.
        env = {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "LANG", "LC_ALL") if k in os.environ}
        stage = release / "scripts/beta-host-rehearse.sh"
        state = release / ".artifacts/beta-host-rehearsal"
        compose = ["docker", "compose", "-p", project, "--env-file", str(state / "local.env"),
                   "-f", "deploy/local/compose.yaml", "-f", "deploy/hosted/rehearsal.compose.yaml"]
        try:
            for action in ("up", "verify", "browser"):
                result = subprocess.run([str(stage), action], cwd=release, env=env, capture_output=True, text=True, timeout=420)
                if result.returncode:
                    # Do not echo provider redirects and messages into a shared run log.
                    raise RuntimeError("Archive web rehearsal failed at " + action + ".")
                if action == "browser" and "5 passed" not in result.stdout:
                    raise RuntimeError("The expected five browser checks did not run.")
                print("PASS", action, flush=True)

            # Re-read all shipped application files and libraries from the actual
            # PHP container and compare them with the authenticated inventory.
            manifest = (release / "SHA256SUMS").read_text().splitlines()
            count = 0
            for service, paths in (("app", {"backend/": "/var/www/html/", "shared/": "/var/www/shared/"}),
                                   ("web", {"frontend/build/": "/srv/ravengate/frontend/build/"})):
                lines = []
                for row in manifest:
                    sha, path = row.split("  ", 1)
                    for prefix, target in paths.items():
                        if path.startswith(prefix):
                            lines.append(sha + "  " + target + path[len(prefix):] + "\n")
                if not lines:
                    raise RuntimeError("Empty runtime verification set.")
                result = subprocess.run([*compose, "exec", "-T", service, "sha256sum", "-c", "-"],
                                        cwd=release, env=env, input="".join(lines), capture_output=True, text=True, timeout=120)
                if result.returncode:
                    raise RuntimeError("The running " + service + " files differ from the package.")
                count += len(lines)
            print("PASS", count, "packaged runtime files verified in running containers.")
        finally:
            if (state / ".created-by-beta-local").is_file():
                subprocess.run([*compose, "down", "--volumes", "--remove-orphans"], cwd=release,
                               env=env, check=True, stdout=subprocess.DEVNULL, timeout=90)
            # This unique image was created only for the disposable archive trial.
            subprocess.run(["docker", "image", "rm", project + "-php:latest"], cwd=release, env=env,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    try:
        check(parser.parse_args().archive.absolute())
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as exc:
        raise SystemExit(str(exc))
