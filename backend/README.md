# RavenGate backend

The Laravel control plane. It passes setup messages between two browsers and never handles files.

## Layout

| Path | Holds |
|---|---|
| `app/Identity/` | OIDC, selection, encrypted sessions and private database session records |
| `app/Signaling/` | Shares, delivery, limits and presence |
| `app/Http/` | Signaling controllers and middleware |
| `app/Console/Commands/` | `signal:health`, `signal:check`, `signal:prune`, `beta:prune`, `signal:test-transfer` (tests only) |
| `routes/web.php` and `routes/beta.php` | Account, authenticated share operations and recent invitations |
| `routes/signaling.php` | Signaling endpoints |
| `../shared/signaling-protocol.json` | Messages, limits and timings, shared with the browser |

Sign-in uses a verified OIDC identity and a selected-tester list. Scoped grants also require the matching session cookie. Test principals work only in the `testing` and `acceptance` environments. Use the [local beta](../BETA.md) to run the real protocol with synthetic identities. The [hosted runbook](../Devdocs/runbooks/beta-runtime.md) covers the managed tenant and deployment configuration.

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

`ci-local.sh` fails if the routes differ from [endpoints.json](../specs/003-beta-launch/contracts/endpoints.json).

See the [contracts](../specs/002-signaling-control-plane/contracts/http-api.md), [runbook](../Devdocs/runbooks/signaling.md) and [integration guide](../Devdocs/Phase002/integration.md).
