# RavenGate backend

The Laravel control plane. It passes setup messages between two browsers and never handles files.

## Layout

| Path | Holds |
|---|---|
| `app/Signaling/` | Shares, delivery, limits and presence |
| `app/Http/` | Signaling controllers and middleware |
| `app/Console/Commands/` | `signal:health`, `signal:check`, `signal:prune`, `signal:test-transfer` (tests only) |
| `routes/signaling.php` | Signaling endpoints |
| `../shared/signaling-protocol.json` | Messages, limits and timings, shared with the browser |

Real sign-in arrives in Phase 003. Until then the default verifier refuses everyone, and test principals work only in `testing` and `acceptance` environments.

## Work on it

```bash
composer install
php artisan test        # SQLite in memory
```

Tests that need MariaDB and concurrency, and the running service, use the acceptance environment from the repository root:

```bash
scripts/acceptance-local.sh up
scripts/acceptance-local.sh test all
scripts/acceptance-local.sh down
```

`ci-local.sh` fails if the routes differ from [endpoints.json](../specs/002-signaling-control-plane/contracts/endpoints.json).

See the [contracts](../specs/002-signaling-control-plane/contracts/http-api.md), [runbook](../Devdocs/runbooks/signaling.md) and [integration guide](../Devdocs/Phase002/integration.md).
