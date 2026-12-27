# Beta package and recovery

## Build

From the source checkout, run `scripts/ci-local.sh`. It installs the locked
frontend and backend dependencies, checks the route inventory and excludes the
signaling test page. The final step builds
`.artifacts/local-ci/ravengate-local-ci.tar.gz` and its
`.tar.gz.sha256` sidecar.

To package an already built frontend without repeating the checks, run
`python3 scripts/beta_package.py build`. This requires Python 3.11 or later,
PHP 8.4.1 or later, Composer, and access to the locked dependency downloads
or their cache. It installs production dependencies into a temporary staging
directory with Composer scripts and plugins disabled. No application secrets
or local environment files are copied.

The archive includes the static site, PHP application, production vendor
directory, migrations under `backend/database/migrations`, shared protocol,
host templates, managed identity configuration, and host installation scripts.
It includes the support, local file checker and technology pages, font and library licenses, sign-in
icons, the signaling runbook and the privacy inventory used by the beta runbook.
It also includes `SHA256SUMS`, which covers every packaged file except itself.
The output is byte reproducible for the same source, static build, dependency
contents, file modes and toolchain. Archive metadata and gzip timestamps are
normalised. The build verifies the finished archive before replacing the
previous output.

## Verify and rehearse

From the source checkout, run

```sh
python3 scripts/beta_package.py verify .artifacts/local-ci/ravengate-local-ci.tar.gz
python3 scripts/verify-beta-site.py .artifacts/local-ci/ravengate-local-ci.tar.gz
scripts/rehearse-local-package.sh .artifacts/local-ci/ravengate-local-ci.tar.gz
python3 scripts/test-host-install.py .artifacts/local-ci/ravengate-local-ci.tar.gz
python3 scripts/test-host-web.py .artifacts/local-ci/ravengate-local-ci.tar.gz
```

Verification checks the sidecar, reads the complete gzip stream, rejects
unsafe paths, links and duplicate names, and checks the complete file inventory
and hashes. Rehearsal extracts to temporary directories, boots Laravel with
the packaged dependencies, rejects truncated and unsafe archives, promotes a
candidate and restores the previous package after a simulated health failure.
The rehearsal removes its temporary files on exit. Package unit tests run
with `python3 -m unittest discover -s scripts/tests`.

The [static check](../../scripts/verify-beta-site.py) walks the packaged HTML links,
local anchors, CSS resources and inline startup script hashes. It checks the
actual archive after its inventory and digest have been validated.

The [browser rehearsal](../../scripts/test-host-web.py) serves an extracted
distribution on a separate local stack with new synthetic identities. Keep
ports 9543 and 8125 free. It needs the source checkout's locked Playwright
dependencies, Docker Compose and Chrome. PHP code, Composer libraries, the
signaling protocol, site files, proxy template and configuration checks come
from the archive. Only the runtime setup and test fixtures come from the
checkout. The trial runs five browser checks and compares the running PHP
and web files with `SHA256SUMS`. On exit it removes the unique disposable
stack, volumes, temporary directory and test image. It leaves the main
beta on port 9443 running.

The host installer smoke requires Docker, PHP with PDO MySQL, and Python 3.11
or later. It starts a uniquely named MariaDB container on an ephemeral
loopback port, verifies and extracts the archive into a temporary directory,
and uses synthetic configuration. It tests invalid configuration, protection
against overwriting an existing Apache file, two installations, migration
status and expiry cleanup. It removes only its own container and temporary
release. It also checks that a missing provider connection, strict cross-site callback cookie, local issuer, malformed application key and reused key fail preflight. It does not contact an identity provider or change a hosted service.

The host check reads migration history and required tables and columns. It
reports pending migrations or missing schema elements without applying changes.
The installer runs this check after migrations. On a configured host,
`scripts/beta-host-check.sh --online` also checks the HTTPS responses for the
homepage, JSON health endpoint and anonymous session endpoint. It requests
the configured issuer’s discovery document and verifies the endpoint origins.
Each website response must return HTTP 200 with the expected content. The
session must offer registration, email, Apple and Google. Redirects fail the check. Session
response contents are consumed in memory and never printed.

The SHA256 sidecar detects corruption. Obtain the expected digest through a
trusted channel when transferring a package. A party able to replace both the
archive and its sidecar can generate matching hashes. Verify before creating
the hosted `backend/.env` or running installation. Laravel generates caches
during installation and the deployed tree then differs from the original
inventory.

## Install and restore

Follow the [beta runbook](../runbooks/beta-runtime.md) and [operator guide](../../BETA.md)
for host configuration. Keep the previous verified package and the host
configuration outside the release directory. Back up the database before
migrations and confirm the backup can be restored. An application rollback
alone cannot reverse a database migration. Keep the database and release
versions compatible, or restore the database from the verified backup under
the host's recovery procedure.

Install into a new release directory, configure secrets there, run the host
installation and health checks, then switch the web server to the new
`frontend/build` document root. Check the public site, `/up`, sign-in and
`php artisan signal:check` on the chosen host. Restore the previous document
root and application configuration if checks fail. Schedule
`php artisan beta:prune` every 15 minutes using the same release and
configuration. The host operator owns the production backup, restore and
secret management procedures.
