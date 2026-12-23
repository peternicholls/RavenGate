# Quickstart: Validate the Signaling Control Plane

This guide describes how to check the finished feature. The scripts and tests do not exist until the matching [tasks](tasks.md) are complete.

## Prerequisites

- Docker, Node, npm, PHP 8.3 or later and Composer, as recorded in [setup.md](../../Devdocs/Sprint01/setup.md)
- Ports 8443 and 8880 free on this computer
- Synthetic data only

## 1. Quick checks

```bash
scripts/ci-local.sh
```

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
| `scripts/acceptance-local.sh test continuity` | Reconnects, tabs, timeouts and recovery lose and repeat nothing |
| `scripts/acceptance-local.sh test validation` | Every invalid case gives its [documented category](contracts/http-api.md#refusals) |
| `scripts/acceptance-local.sh test limits` | Each limit admits exactly its number under concurrent requests |
| `scripts/acceptance-local.sh test operations` | Counts match, logs contain no marked values, and database upgrade and rollback keep existing records |

## 4. Long and load checks

```bash
scripts/acceptance-local.sh soak
scripts/acceptance-local.sh load
```

- `soak` runs a 15-minute exchange with repeated interruptions.
- `load` uses the fixed [load profile](research.md#r15-load-profile). It measures each method at capacity for 15 minutes, then overloads the service and reports the recovery time.

The 10-second polling and 60-second recovery targets are provisional. The scripts report them without failing. Not recovering at all is a failure.

These are phase acceptance runs, not everyday checks.

## 5. Stop

```bash
scripts/acceptance-local.sh down
```

This removes only the acceptance containers, database and certificate.
