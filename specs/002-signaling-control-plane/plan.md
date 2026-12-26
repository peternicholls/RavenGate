# Implementation Plan: Signaling Control Plane

**Branch**: `002-signaling-control-plane` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-signaling-control-plane/spec.md`

## Summary

Build the service that passes setup messages between two browsers. Laravel stores every accepted message in MariaDB, assigns it a position and delivers it by stream or polling. Connection records and short-lived claims, changed under a database lock, enforce the one-stream rule across all workers. The browser client acknowledges what it has applied, retries what was not acknowledged, and resynchronises when it cannot continue. Once a browser reports a direct connection, it gives up its server connection and only checks in, so transfers do not use up server places.

Design detail is in [research.md](research.md), [data-model.md](data-model.md) and [contracts/](contracts/).

## Technical Context

**Language/Version**: PHP 8.4 for the backend container (Composer allows 8.3 or later); TypeScript 6 in strict mode

**Primary Dependencies**: Laravel 13, SvelteKit 3, Svelte 5. New: the PHP `pdo_mysql` extension and `@playwright/test` as a development dependency. No new production package.

**Storage**: MariaDB 11.8 LTS. SQLite in memory remains for unit tests that do not involve locking.

**Testing**: PHPUnit for unit and feature tests; a multi-process suite against MariaDB; Vitest for the client; Playwright with Chrome and Firefox for real tabs

**Target Platform**: Shared PHP hosting with PHP-FPM behind a web server. Local acceptance uses Docker with nginx, PHP-FPM and MariaDB.

**Project Type**: Web application with separate backend and frontend

**Performance Goals**: 95% of messages delivered within 2 seconds and 95% of ordinary requests completed within 1 second at documented capacity

**Constraints**: 60-second request limit; stream lifetime of 25–55 seconds; no background process; 8,192-byte messages

**Scale/Scope**: Test allocation of 8 workers with 2 reserved, giving 6 held connections, or 3 two-peer shares waiting or setting up. Pairs that have stepped back hold no connection. These are test assumptions, not production capacity.

## Constitution Check

*Checked against constitution 1.3.0 before research and again after design.*

| Rule | Design response | Before | After |
|---|---|---|---|
| I. Direct-only transfer | Only setup messages are accepted. An approved endpoint list blocks upload and relay routes. | Pass | Pass |
| II. Trust before bytes | No file data exists in this phase. Peer messages need an approved receiver. SAS gating stays in Phase 003. | Pass | Pass |
| III. Integrity first | No file hashing here. Setup messages are acknowledged and applied once. | Pass | Pass |
| IV. No server-side file storage | No file fields or upload endpoint. Connection messages are never delivered after 10 minutes and are then removed by the clean-up rules in the data model. | Pass | Pass |
| V. Resumability | Positions, acknowledgement and resynchronisation. File resume stays in Phase 005. | Pass | Pass |
| Limits and message sizes | All constitution values used unchanged | Pass | Pass |
| Trust gates after a lost connection | Approval stands, but a new attempt clears both confirmations, so both people compare again | Pass | Pass |
| Telemetry without content | Check-ins carry only a state, an attempt number and a position | Pass | Pass |
| Hosting limits | One stream per user per share, 25–55 seconds, no daemon or socket server | Pass | Pass |
| Encrypted signaling only | Plain HTTP requests are refused, not redirected | Pass | Pass |
| Constants in one place | One shared protocol file is read by both applications | Pass | Pass |
| Security review | Required before phase exit for access checks and limits | Pass | Pass |

There are no violations to justify.

## Project Structure

### Documentation (this feature)

```text
specs/002-signaling-control-plane/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   ├── messages.md
│   ├── principal.md
│   └── endpoints.json
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
shared/
└── signaling-protocol.json          # Limits, types, categories and timings

backend/
├── Dockerfile.acceptance            # PHP-FPM with pdo_mysql
├── compose.acceptance.yaml          # nginx (HTTPS), PHP-FPM, MariaDB
├── docker/acceptance/               # nginx, PHP-FPM, PHP and entrypoint settings
├── app/
│   ├── Console/Commands/            # Configuration check, health and pruning
│   ├── Http/Controllers/Signaling/  # Messages, stream, poll, leave
│   ├── Http/Middleware/             # Encrypted transport, size, principal
│   ├── Models/Signaling/
│   └── Signaling/                   # Validation, delivery, limits, timeouts, logging
├── config/signaling.php
├── database/migrations/
├── routes/signaling.php
└── tests/{Unit,Feature,Concurrency}/Signaling/

frontend/
├── src/lib/signaling/               # Client, transports, retry, batching, tabs
├── src/routes/dev/signaling/        # Test page, absent from production builds
├── tests/signaling/                 # Vitest
└── e2e/                             # Playwright

scripts/
├── ci-local.sh                      # Existing checks plus approved endpoints
└── acceptance-local.sh              # Database, browser and load acceptance

Devdocs/
├── Phase002/                        # Evidence and health view research
└── runbooks/signaling.md
```

**Structure Decision**: Extend the existing `backend/` and `frontend/` applications. `shared/` is new so that both read the same protocol constants. The Phase 001 fixture in `experiments/hosting/` stays unchanged as evidence.

## Key Design Rules

1. **Lock order** is principal, share, join throttle, session, then capacity. Every write follows it, and deadlocks are retried up to three times.
2. **Overdue timeouts commit first.** A second transaction then covers duplicate checking, limits, the state change, the position and storage. The acknowledgement is sent after commit, and a refusal never undoes a timeout.
3. **The database decides** which connection is current. Each held request checks its token at least every 250 ms.
4. **Timeouts are calculated**, not scheduled. Any request that touches a share applies overdue timeouts, and a waiting peer's own loop detects them.
5. **Logging uses an allowed-field list.** Exceptions are logged by class only because database errors can include message content.

6. **One deadline decides presence.** Each session stores when it times out. Every check reads that value, so the 2-minute and 10-minute periods cannot be mixed up.
7. **Check-ins are separate from ordinary sending.** Ordinary sending stops the client after 2 minutes without an answer. A check-in never does.

## Risks

| Risk | Response |
|---|---|
| Rapid stream replacement briefly uses extra workers | A newer stream takes over the existing place. Closing streams still count towards capacity. When there is no room for both, the older one closes first, so the reserve stays free. Each session may open 10 streams a minute. Measured in the load test and covered by the security review. |
| Database polling by held requests is slow | Index the delivery query and measure at capacity before accepting the figures. |
| A device sleeps for longer than the 10-minute direct period, and its approval ends | Phases 004 and 005 must confirm the period against long transfers and FR-RESUME-013. |
| A receiver who vanishes after stepping back blocks a new approval for up to 10 minutes | The other browser normally notices the lost connection and returns. The sender can also leave. The period is provisional. |
| A returning pair must compete for places when the service is full | Waiting items and sent messages still pass without a held connection, but more slowly. Measure it in the load run. |
| Browsers slow down timers in hidden tabs, so check-ins arrive late | The direct period allows for several late check-ins. Phase 004 must test real connections in hidden tabs. |
| A client reports a direct connection that does not exist | It only gives up its own server connection. The report opens no gate and proves nothing. |
| Expired connection details stay stored while the service is idle | They are never delivered. The host must run the clean-up command every 15 minutes before real data is used. |
| MariaDB is unavailable on the chosen host | Confirm it when the host is selected. Production hosting remains undecided. |
| Web server error logs include client addresses | Error logging is restricted, and the redaction test scans the real log files. |
| Changing the repository affects the Phase 001 verifier | The verifier is tied to a frozen revision and already fails. This phase does not alter Phase 001 evidence. |

## Complexity Tracking

No constitution violations.
