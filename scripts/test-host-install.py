#!/usr/bin/env python3
"""Exercise the packaged host installer against a disposable loopback MariaDB."""

import argparse
import base64
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time
import uuid

from beta_package import extract_archive

IMAGE = "mariadb:11.8@sha256:2b25eed044d8a905fc485627cd479a424b44561ae5f5a39b63cc3e89edbb20d8"


def run(args, *, env=None, cwd=None, ok=True):
    result = subprocess.run(args, env=env, cwd=cwd, text=True, capture_output=True, timeout=180)
    if (result.returncode == 0) != ok:
        # Installer output can contain connection details. Keep it out of logs.
        raise RuntimeError(f"{Path(args[0]).name} returned an unexpected status ({result.returncode}).")
    return result.stdout.strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    password = secrets.token_hex(24)
    root_password = secrets.token_hex(24)
    name = "ravengate-install-smoke-" + uuid.uuid4().hex
    base_env = {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "LANG", "LC_ALL") if k in os.environ}
    docker_env = dict(os.environ, MARIADB_PASSWORD=password, MARIADB_ROOT_PASSWORD=root_password,
                      MARIADB_DATABASE="ravengate_smoke", MARIADB_USER="ravengate_smoke")
    container = None
    try:
        with tempfile.TemporaryDirectory(prefix="ravengate-host-install-") as temporary:
            release = Path(temporary) / "release"
            extract_archive(args.archive.absolute(), release)
            container = run([
                "docker", "run", "--detach", "--rm", "--name", name,
                "--label", "org.ravengate.install-smoke=" + name,
                "--publish", "127.0.0.1::3306", "--env", "MARIADB_PASSWORD",
                "--env", "MARIADB_ROOT_PASSWORD", "--env", "MARIADB_DATABASE",
                "--env", "MARIADB_USER", IMAGE,
            ], env=docker_env)
            binding = run(["docker", "port", container, "3306/tcp"])
            if not binding.startswith("127.0.0.1:") or not binding.split(":")[-1].isdigit():
                raise RuntimeError("MariaDB was not bound exclusively to loopback.")
            port = binding.split(":")[-1]
            for _ in range(90):
                try:
                    run(["docker", "exec", container, "healthcheck.sh", "--connect", "--innodb_initialized"])
                    break
                except RuntimeError:
                    time.sleep(1)
            else:
                raise RuntimeError("Disposable MariaDB did not become healthy.")

            config = {
                "APP_NAME": "RavenGate", "APP_ENV": "production", "APP_DEBUG": "false",
                "APP_URL": "https://beta.example.test",
                "APP_KEY": "base64:" + base64.b64encode(secrets.token_bytes(32)).decode(),
                "DB_CONNECTION": "mariadb", "DB_HOST": "127.0.0.1", "DB_PORT": port,
                "DB_DATABASE": "ravengate_smoke", "DB_USERNAME": "ravengate_smoke",
                "DB_PASSWORD": password, "SESSION_DRIVER": "database", "SESSION_ENCRYPT": "true",
                "SESSION_SECURE_COOKIE": "true", "SESSION_SAME_SITE": "lax", "SESSION_LIFETIME": "480",
                "CACHE_STORE": "database", "QUEUE_CONNECTION": "sync", "LOG_CHANNEL": "signaling",
                "SIGNALING_HASH_KEY": secrets.token_hex(32), "SIGNALING_WORKERS": "8",
                "SIGNALING_RESERVED_WORKERS": "2", "SIGNALING_REQUEST_LIMIT": "60",
                "SIGNALING_TEST_PRINCIPALS": "false", "OIDC_ISSUER": "https://issuer.example.test/",
                "OIDC_CLIENT_ID": "synthetic-client", "OIDC_CLIENT_SECRET": secrets.token_hex(32),
                "OIDC_REDIRECT_URI": "https://beta.example.test/auth/callback",
                "OIDC_PROVIDER_MODE": "auth0", "OIDC_EMAIL_CONNECTION": "RavenGate-Email",
                "OIDC_GOOGLE_CONNECTION": "RavenGate-Google", "OIDC_APPLE_CONNECTION": "RavenGate-Apple",
                "BETA_ALLOWED_EMAILS": "smoke@example.test", "BETA_REGISTRATION_ENABLED": "true",
            }
            envfile = release / "backend/.env"
            def write_env():
                envfile.write_text("".join(f"{key}={value}\n" for key, value in config.items()))
                envfile.chmod(0o600)

            write_env()
            install = [str(release / "scripts/beta-host-install.sh"), "--apply", "--apache"]
            config["APP_DEBUG"] = "true"
            write_env()
            run(install, cwd=release, env=base_env, ok=False)
            config["APP_DEBUG"] = "false"
            for field, invalid in (
                ("APP_KEY", "abc"), ("APP_KEY", "base64:invalid!"),
                ("APP_KEY", "base64:" + base64.b64encode(b"short").decode()),
                ("OIDC_GOOGLE_CONNECTION", ""), ("OIDC_APPLE_CONNECTION", ""),
                ("OIDC_EMAIL_CONNECTION", ""), ("OIDC_ISSUER", "https://localhost:9443/"),
                ("SESSION_SAME_SITE", "strict"), ("SIGNALING_HASH_KEY", config["APP_KEY"]),
            ):
                original = config[field]
                config[field] = invalid
                write_env()
                run(install, cwd=release, env=base_env, ok=False)
                config[field] = original
            write_env()

            index = release / "frontend/build/index.php"
            index.write_text("existing operator file\n")
            run(install, cwd=release, env=base_env, ok=False)
            if index.read_text() != "existing operator file\n":
                raise RuntimeError("Installer overwrote an existing file.")
            index.unlink()

            run(install, cwd=release, env=base_env)
            run(install, cwd=release, env=base_env)
            if index.read_bytes() != (release / "deploy/hosted/front-controller.php").read_bytes():
                raise RuntimeError("Apache front controller was not installed.")
            backend = release / "backend"
            run([str(release / "scripts/beta-host-check.sh")], cwd=release, env=base_env)
            db_env = dict(base_env, SMOKE_PORT=port, SMOKE_PASSWORD=password)
            php = (
                '$db = new PDO("mysql:host=127.0.0.1;port=".getenv("SMOKE_PORT").";dbname=ravengate_smoke",'
                '"ravengate_smoke",getenv("SMOKE_PASSWORD"),[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);'
            )
            seed = php + '$db->exec("INSERT INTO signal_events (event,reason,occurred_at) VALUES ' \
                "('exception','installer_smoke_old',UTC_TIMESTAMP()-INTERVAL 8 DAY)," \
                "('exception','installer_smoke_new',UTC_TIMESTAMP())\");"
            run(["php", "-r", seed], cwd=backend, env=db_env)
            run(["php", "artisan", "beta:prune", "--no-interaction"], cwd=backend, env=base_env)
            run(["php", "artisan", "beta:prune", "--no-interaction"], cwd=backend, env=base_env)
            count = php + '$q=$db->query("SELECT reason FROM signal_events WHERE reason LIKE \'installer_smoke_%\'");' \
                'echo implode(",", $q->fetchAll(PDO::FETCH_COLUMN));'
            if run(["php", "-r", count], cwd=backend, env=db_env) != "installer_smoke_new":
                raise RuntimeError("Pruning did not remove only the expired event.")
            delete_lock = php + '$db->exec("DELETE FROM signal_capacity WHERE id = 1");'
            run(["php", "-r", delete_lock], cwd=backend, env=db_env)
            run([str(release / "scripts/beta-host-check.sh")], cwd=release, env=base_env, ok=False)
            restore_lock = php + '$db->exec("INSERT INTO signal_capacity (id) VALUES (1)");'
            run(["php", "-r", restore_lock], cwd=backend, env=db_env)
            run([str(release / "scripts/beta-host-check.sh")], cwd=release, env=base_env)
            remove_migration = php + """$db->exec("DELETE FROM migrations WHERE migration='2026_12_26_000001_extend_beta_share_lifecycle'");"""
            run(["php", "-r", remove_migration], cwd=backend, env=db_env)
            run([str(release / "scripts/beta-host-check.sh")], cwd=release, env=base_env, ok=False)
            drift = php + """$db->exec("INSERT INTO migrations (migration,batch) VALUES ('2026_12_26_000001_extend_beta_share_lifecycle',999)");"""
            drift += '$db->exec("ALTER TABLE signal_shares DROP COLUMN code_hash");'
            run(["php", "-r", drift], cwd=backend, env=db_env)
            run([str(release / "scripts/beta-host-check.sh")], cwd=release, env=base_env, ok=False)
            print("PASS: verified archive, rejected invalid configuration and overwrite, installed twice, checked schema and pruning, and detected missing capacity row, pending migrations and schema drift.")
    finally:
        if container:
            # Only the exact container created above may be removed.
            subprocess.run(["docker", "rm", "--force", "--volumes", container],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        raise SystemExit(f"Installer rehearsal failed: {error}")
