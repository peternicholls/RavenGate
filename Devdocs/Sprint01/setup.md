# Sprint 01 setup record (partial)

Task: T003 · Phase 1 Setup · Status: **complete (owner-confirmed; issuer deferred by owner)**. Only the local facts below are recorded. The remaining items need named owners and cannot be filled from this machine.

Written for: the single project owner who completes the host, device and issuer rows.

Owner of record: Peter Nicholls (per the project owner's statement on 2026-12-22). Open rows below need the project owner’s facts or an explicit deferral.

## Recorded locally (macOS contributor machine, observed 2026-12-22)

| Item | Observed value |
|---|---|
| OS | macOS 27.3.1 (Darwin 27.3.0) |
| Architecture | arm64 |
| Shell | zsh |
| Node.js | v26.15.1 |
| npm | 11.21.3 |
| PHP CLI | 8.6.1 (NTS) |
| Composer | 2.11.4 |
| Candidate revision | f8e1111daa54f1d40c55920987698e3392d40e7c |

Local work mode (directed by the owner): local only. Docker is used on demand, as each need arises. CI runs locally on the Mac Studio, not on GitHub Actions. No hosted CI or workflow file. Issues and other relevant postings go to GitHub issues as backlog.

| Item | Observed value |
|---|---|
| Local device | Mac Studio, Apple M2 Ultra, 128 GiB unified memory (model Mac14,14) |

| Item | Observed value |
|---|---|
| Docker engine | 29.10.2 (Docker Desktop, linux arm64 VM) |
| Docker context | desktop-linux |
| Docker Compose | v5.8.1 |
| VM resources | 24 CPUs, about 31 GiB memory |

This is a local stand-in for the shared-host profile, not a substitute for it. H1 still needs an authorised host.

Still unrecorded for the contributor host: complete PHP extension inventory. The backend container pins its required PDO SQLite extension in the Dockerfile. The Linux CI runner profile is not applicable: no GitHub CI.

Repository state: frontend/ and backend/ are now scaffolded under T031–T032. Frontend resolved versions are SvelteKit 3.6.0, Svelte 5.63.0, TypeScript 6.0.3, Vite 8.4.5 and Vitest 5.1.2 in package-lock.json. Backend is Laravel 13.49.0 with PHPUnit 12.5.50 and exact package versions in composer.lock. The host has PHP 8.6.1; the local backend container uses the PHP 8.4 CLI image with PDO SQLite. Select the authorised deployment PHP profile separately.

Owner-directed local runtime: Docker Compose runs Laravel on the loopback interface (see backend/compose.yaml). Application source, SQLite database at backend/database/database.sqlite and Laravel storage directories are bind-mounted from the Mac checkout; Composer vendor files use a Docker named volume. The test suite uses SQLite :memory:. This is local development storage and does not select production persistence or authorize production identity, audit or journal data collection. A local GET / returned HTTP 200 from the container and Laravel reported all three default migrations applied. T031/T032 checks and the T034 clean replay are recorded in [CI evidence](evidence/CI.md).

T033/T034 local CI is `scripts/ci-local.sh`; it runs on the Mac Studio and has no hosted workflow. It performs separate `npm ci` + frontend check/unit/build and locked Composer install + Laravel tests, refuses common credential-bearing environment variables, audits local routes, stages a source/build bundle only after green checks, scans staged content for secret files and common credential formats, and writes `.artifacts/local-ci/ravengate-local-ci.tar.gz`. A deliberate failing test in a separate copy returned nonzero and did not package. Generated output is ignored. It does not deploy or use deployment credentials. Clean replay with both HTTP 200 starts, repeated artifact digests, route audit, corruption rejection and rollback evidence are recorded in [CI evidence](evidence/CI.md).

## Owner answers (2026-12-22)

| Item | Answer |
|---|---|
| Shared-host profile for H1 | Not required for now. The local Docker profile is enough. H1 still needs an authorised host before its evidence can be accepted. |
| Browsers | Chrome and Safari on macOS; Microsoft Edge also installed. Firefox is not installed. Current Chrome bundle version observed as 159.0.8154.108; Safari bundle version 27.3.1; Edge version not captured. |
| Database driver | Owner-directed local development choice: SQLite on the Mac bind-mounted database file for the Docker website runtime; SQLite `:memory:` for PHPUnit. Production database choice remains open. |
| Missing resources | Owner has no further list. Best guess: none beyond the rows in this file. |
| Issuer options | Owner deferred this for now (2026-12-22). Not chosen. Revisit when identity work starts (ADR 03 / Phase 003). |

## Still open

| Item | Owner | Status |
|---|---|---|
| Issuer options (local test issuer and candidate deployment issuer) | Peter Nicholls | Deferred by owner; revisit at identity work |
| Database driver | Peter Nicholls | Best guess recorded, owner to confirm |

No host, device, issuer or measurement result has been observed. Values in this table must not be filled from assumptions.
