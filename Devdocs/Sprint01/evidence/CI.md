# Local CI and package rehearsal

Task: T034 · Sprint 1 Phase 5 · local Mac Studio profile only
Runner: macOS 27.3.1 arm64, Node 26.15.1/npm 11.21.3, host PHP 8.6.1/Composer 2.11.4, Docker Desktop Linux arm64 VM.
CI entrypoint: `scripts/ci-local.sh`
Disposition: **Clean replay and local packaging gates passed. This does not qualify a hosted runner or deployment.**

## Clean replay and checks

A clean temporary copy of the current candidate was made without `.env`, SQLite data, dependency directories, build output, or Git metadata. The CI script installed frontend dependencies with `npm ci`, ran `svelte-check`, two Vitest tests and the SvelteKit build, installed backend dependencies from `composer.lock`, and passed two PHPUnit tests. Laravel's PHPUnit configuration supplies a fixed test-only app key and uses SQLite `:memory:`. For the website runtime, the clean copy created its own local `.env` and key from `.env.example`, then used SQLite and storage on the Mac bind mounts.

The frontend build uses a stable SvelteKit version name. Two consecutive local CI runs produced identical artifact SHA-256 values:

`192895b5d9af60f3d9202a48ff637c8193fa4e5708c4fc2eb81a5a8e8a1126b8`

The clean-copy replay produced the same artifact digest. The bundle contains SvelteKit server/client output and the Laravel application source, migrations and Composer manifests. It excludes `.env`, Composer vendor files, the Mac SQLite database and Laravel storage contents. It is a disposable validation bundle, not a deployable release package.

Reproduction commands from the checkout root:

```sh
./scripts/ci-local.sh
shasum -a 256 .artifacts/local-ci/ravengate-local-ci.tar.gz
./scripts/rehearse-local-package.sh .artifacts/local-ci/ravengate-local-ci.tar.gz
```

To reproduce the clean-copy replay, create a temporary copy without checkout state or generated dependencies, then run the same entrypoint:

```sh
REPLAY_DIR="$(mktemp -d /tmp/ravengate-replay.XXXXXX)"
rsync -a --exclude='.git' --exclude='node_modules' --exclude='.svelte-kit' \
  --exclude='vendor' --exclude='.env' --exclude='database.sqlite' \
  --exclude='.artifacts' ./ "$REPLAY_DIR/"
(cd "$REPLAY_DIR" && ./scripts/ci-local.sh)
shasum -a 256 "$REPLAY_DIR/.artifacts/local-ci/ravengate-local-ci.tar.gz"
```

In that clean copy, the owner then ran `cp -n .env.example .env`, `php artisan key:generate`, created `database/database.sqlite`, and started the local backend with `APP_PORT=18000 docker compose up --build -d`. The frontend started with `npm run dev -- --host 127.0.0.1 --port 15173`. The frontend root and backend root and `/up` each returned HTTP 200. Both containers/listeners were local-only. The clean replay used the same Mac toolchain and returned the digest above. The rehearsal script prints its temporary directory so its files can be inspected or removed after review.

The package rehearsal validates and promotes only inside a new temporary directory. It rejects a truncated copy before promotion and restores a sentinel-marked prior package. The two byte-identical archive runs and clean-copy replay each returned the digest above.

## Route and secret checks

The route audit found only `GET|HEAD /` and Laravel's `GET|HEAD up` health route. Laravel's generated local-disk GET/PUT routes were disabled; no transfer, upload or download routes remain. The CI script fails if any route outside `/` and `up`, or any non-read-only method, appears.

The staged bundle scan passed. It rejects environment/auth/key files and common AWS access key, GitHub token, live Stripe key and PEM private-key formats. A negative run with `GH_TOKEN` set stopped before checks or packaging and left no artifact. The environment guard covers named common credential variables; it is a local guardrail and does not prove absence of every credential source or pattern.

## Corrupt package and rollback rehearsal

In a disposable temporary directory, the valid archive passed `tar -tzf`, was extracted to staging and promoted to a disposable live directory. A deliberately truncated archive failed archive validation before promotion. The previous known-good directory was then restored and its sentinel content matched. This rehearsed filesystem promotion and rollback mechanics only; no running service or production package was changed.

After rollback in the clean copy, SvelteKit at `127.0.0.1:15173` and Docker-hosted Laravel at `127.0.0.1:18000` both returned HTTP 200; Laravel `/up` also returned HTTP 200. Both listeners were local-only. The temporary frontend dev server and Docker service were stopped after the probe. The primary Laravel Docker service remains local development infrastructure with its SQLite database and storage bind-mounted to the Mac disk.

## Deliberately failing pipeline

A second clean temporary copy was created. In that copy only, the landing test's expected heading was changed to a deliberately wrong string. `./scripts/ci-local.sh` exited 1 after Vitest reported one failed test; `.artifacts/local-ci/ravengate-local-ci.tar.gz` did not exist. The unmodified candidate's passing run still produced the artifact with the digest above. No source test was changed in the project checkout.

## Limits and disposition

This verifies locked dependency installation, tests, builds, bundle inventory, redaction gates, route boundaries, clean replay, repeatability and a disposable rollback rehearsal on one Mac. It does not establish repeatability across machines, hosted CI, production deployment, backup/restore durability, application-level rollback, a production database, production retention/deletion policy, identity integration or any file-transfer behavior. No deployment credentials were used. T034 evidence is complete for its local scope; wider profile and release gates remain open.
