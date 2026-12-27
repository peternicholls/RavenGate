# Implementation plan · Verified private beta

**Branch** `003-beta-launch` · 2026-12-26 · [Specification](spec.md)

## Summary

Deliver a public SvelteKit site with a gated transfer workspace. Use verified OIDC sessions for share grants on the existing Laravel signaling service. The ordered phases are identity and comparison (003), direct file exchange (004), then interruption recovery (005). Check the v1-critical diagnostics before the private beta handoff. Keep 006–008 in the post-v1 plan.

## Technical context

- SvelteKit 3, Svelte 5, strict TypeScript, Node 26, static adapter. Pre-render the site and load account state only in the browser. Keep credentials in same-origin, expiring server sessions.
- PHP 8.3+ and Laravel 13. MariaDB for multi-worker tests. SQLite for isolated tests. FPM behind nginx with a 60-second cap and a reserved pool for ordinary requests. No WebSocket service or transfer daemon.
- Local TLS, private test issuer and captured email. Hosted profile uses a separate externally managed issuer. Keep signing keys, delivery credentials and tester addresses outside the artifact.
- PHPUnit, Vitest and Playwright with independent browser contexts. Replay the prior signaling acceptance suite, check both transports and aim for p95 delivery under 2 seconds at configured capacity. Test complete login, approvals, bilateral and negative comparisons, direct file integrity and restoration separately.
- Capacity is per profile. Two waiting browsers consume two held requests until confirmation. The eight-worker reference with two reserved workers permits three simultaneous pairs in setup. Stepped-back connections relinquish held requests.

## Constitution check

| Principle | Before design | Integration proof |
|---|---|---|
| I | STUN or local host candidates only. Tailnet requires informed opt-in | Inspect RTC configuration, negative network path and both notices |
| II | Verified issuer, explicit approval, fresh two-sided comparison | Two-account browser flow, denial and race tests. No application traffic until both decisions |
| III | SHA-256, reviewed pinned streaming exception | Independent vectors and received bytes in 004. No v1.5 claims |
| IV | Server endpoints admit only account, share and signaling operations | Exact route inventory, body limits, synthetic log and retention checks |
| V | Metadata and local handles only, no bytes in IndexedDB | Reopen, denial and restart tests in 005 |
| Review | Security-sensitive implementation needs independent review | Record findings and rechecks separately from owner release approval |

The post-design boundary is unchanged. The issuer and retention profile below apply to this local build. No production dataset or publication is part of the rehearsal.

## Project structure

[Research](research.md), [data model](data-model.md), [contracts](contracts/), [tasks](tasks.md) and [quickstart](quickstart.md) cover the feature. Runtime code lives in `backend/app/Identity`, `backend/app/Signaling`, `frontend/src/lib/connect`, `frontend/src/routes` and `deploy`. The later phase packages own the transfer engine and recovery metadata.

## Complexity tracking

A separate local issuer exercises the real callback and email verification without touching a live tenant. It is not part of the hosted service. TLS and same-origin routing use the same interface for each profile. Keep local provider setup and hosted credentials entirely separate.
