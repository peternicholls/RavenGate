# Quickstart: Validate the Signaling Control Plane

This guide describes how to check the finished feature.

## Prerequisites

- Docker, Node, npm, PHP 8.3 or later and Composer, as recorded in [setup.md](../../Devdocs/Sprint01/setup.md)
- Chrome, and Firefox for Playwright: run `npm ci` and `npx playwright install firefox` in `frontend/`
- Ports 5173, 8443 and 8880 free on this computer
- Synthetic data only

## 1. Quick checks

```bash
scripts/ci-local.sh
```

Run this while the acceptance environment is stopped.

Expected: tests, type checks, build, approved endpoints and artifact redaction all pass.

## 2. Start the acceptance environment

```bash
scripts/acceptance-local.sh up
```

This creates a test certificate and starts nginx, PHP-FPM with eight workers and an empty MariaDB database.

```bash
curl --cacert .artifacts/acceptance/ca.pem https://localhost:8443/up
curl -i http://localhost:8880/signal/poll
```

Expected: 200 from the first and 403 `insecure_transport` from the second.

## 3. Validate each story

| Command | Expected result |
|---|---|
| `scripts/acceptance-local.sh test exchange` | All message types arrive in every stream and polling combination |
| `scripts/acceptance-local.sh test continuity` | Reconnects, tabs, timeouts, recovery and stepping back lose and repeat nothing |
| `scripts/acceptance-local.sh test validation` | Every invalid case gives its [documented category](contracts/http-api.md#refusals), and the service matches every documented item |
| `scripts/acceptance-local.sh test limits` | Each limit admits exactly its number under concurrent requests |
| `scripts/acceptance-local.sh test operations` | Counts match, logs contain no marked values, database upgrade and rollback keep existing records, an exchange carries on after a restart, and stepped-back people keep their places through a 5-minute outage |

## 4. Long and load checks

```bash
scripts/acceptance-local.sh soak
scripts/acceptance-local.sh load
```

- `soak` runs a 15-minute exchange with repeated interruptions.
- `load` uses the fixed [load profile](research.md#r15-load-profile). It measures each method at capacity for 15 minutes, then overloads the service three times and reports each recovery time: with people connected by stream, by polling, and with extra clients that ignore the stated wait. Finally it measures three new shares for 5 minutes while ten pairs have stepped back.

The 10-second polling and 60-second recovery targets are provisional. The scripts report them without failing. Not recovering at all is a failure.

These are phase acceptance runs, not everyday checks. `soak` takes about 16 minutes and `load` about 50. Run them one at a time, because both need the service's six connection places. For a quick look, use `soak 1`, `load --trial`, `load --only overload` (the runbook's practice) or `load --only stepped-back`. Short runs are not evidence.

Results are written to `.artifacts/signaling/`.

## 5. Stop

```bash
scripts/acceptance-local.sh down
```

This removes only the acceptance containers, database and certificate.
