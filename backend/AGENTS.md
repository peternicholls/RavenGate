# Backend guidance for coding agents

- Read [README.md](README.md), [CONTRIBUTING.md](../CONTRIBUTING.md) and the [constitution](../.specify/memory/constitution.md) first.
- Install from the lockfile with `composer install`. Do not add packages or install system software without the owner's agreement.
- The signaling service must keep to its [contracts](../specs/002-signaling-control-plane/contracts/http-api.md), and `shared/signaling-protocol.json` is the source for limits and timings.
- No file uploads, relays, daemons or unlisted endpoints.
- Run `php artisan test` before reporting a change as done.
