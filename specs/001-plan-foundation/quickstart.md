# Validation guide

## Available now

From the checkout root on main, with Bash and the local feature pointer set by Speckit, run

```sh
SPECIFY_FEATURE=001-plan-foundation bash .specify/scripts/bash/check-prerequisites.sh --json --require-spec --require-tasks --include-tasks
```

Expect the feature directory, research, model, contracts, quickstart and tasks. This checks file discovery only.

## During Sprint 1 execution

Use a second clean checkout with the exact Node, npm, PHP, extensions and Composer versions recorded in Devdocs/Sprint01/setup.md. The following is the proposed command contract for future shells. No application exists at planning time.

```sh
(cd frontend && npm ci && npm run check && npm run test:unit -- --run && npm run build)
(cd backend && composer install && cp -n .env.example .env && php artisan key:generate && php artisan test)
```

Use disposable local settings. In separate terminals start the shells, then probe both from a third terminal.

```sh
(cd frontend && npm run dev -- --host 127.0.0.1 --port 5173)
(cd backend && php artisan serve --host=127.0.0.1 --port=8000)
curl -fsS http://127.0.0.1:5173/
curl -fsS http://127.0.0.1:8000/up
```

Expect two HTTP 200 responses, a visible foundation page and healthy backend. Check the route list for zero transfer endpoints. Stop both servers. Compare clean CI checks and artifact inventory with local results. Rehearse one deliberately failing assertion on a disposable revision, confirm no package is promoted, then verify green on the unchanged candidate. Scan logs and archives for synthetic secret markers and local environment files. Any match fails.

## Owner decision rehearsal

1. Trace PRD §6.2 through FR-TAILNET-002 and VER-V1-005 to both-party disclosure at the S9 gate. Remove the assignment in a scratch copy and confirm the reconciliation reports a gap.
2. Run [H1, B1 and U1](research.md). Check that duplicate streams, blocked ICE and stale comparison state cannot produce false passes.
3. Walk each threat through its negative scenario. Inspect the top ten triggers and verify the designated owner can describe the response.
4. Apply the [handover contract](contracts/evidence.md) to a sample complete pack, then omit the security decision criterion and separately change a digest. Expect READY, HOLD, HOLD. Record real evidence separately and never count simulated decisions.

## Trace audit

From repository root with Python 3 run

```sh
python3 specs/001-plan-foundation/validate.py --inventory
python3 specs/001-plan-foundation/validate.py --self-test
python3 specs/001-plan-foundation/validate.py
```

The first command lists current IDs (195 at planning). The second uses fixtures. The third requires the two real CSVs from T005. Exit 0 means structural agreement, 1 means discrepancies and 2 means unavailable or malformed input. The owner checks content separately. Never substitute fixtures for evidence.

## Environment and delivery checks

Record OS, architecture, shell, Node/npm, PHP, required extensions, Composer, browser builds and database driver for a clean macOS contributor machine and Linux CI runner. Pin actual versions and dependency locks. Record host differences and missing dependencies. Demonstrate failure on missing configuration, then repeat cleanly with disposable settings. Verify fixture principals cannot bind in production mode.

Build twice from the same inputs and compare unpacked paths and content digests, explaining any generated differences. Require matching deployable content. In a disposable directory promote a verified package, reject a corrupted copy, restore the previous known-good package and repeat both health probes. Check HTTP status explicitly, not only curl exit status. Preserve sanitised results without publishing anything.

Rehearse all G1–12 conditions by removing one required record at a time. Also try a failed H1 with all signatures, a changed source file, a stale manifest and an unowned deferral. Each must hold.
