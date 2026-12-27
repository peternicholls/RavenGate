# Phase 008 — Add-on and release handover

**Target** v1.5 · **Status** Planned after Phases 001–007

## User stories

1. **P1 — Integrate the transfer experience.** A SvelteKit developer installs the package in a clean sample app, supplies its own identity integration and uses the stores and components to complete a verified transfer.
2. **P1 — Operate the service.** An operator follows the deployment and incident guides, checks capacity and health, rehearses migration and rollback and identifies the responsible owner.
3. **P1 — Decide readiness.** The owner can inspect test evidence, open issues, release boundaries and proposed deferrals before deciding on the v1.5 release.

## Requirements

- FR-ADDON-001..004 require the Svelte stores, components and server endpoints in PRD §13. The endpoints support both SSE and long polling with the existing security and size limits.
- FR-TAILNET-006 and VER-V15-004 exclude a companion agent and Tailnet Direct. NFR-SEC-001..004, 006..007 and NFR-OPS-001..005 remain binding.
- VER-V15-001..003 require encrypted transfer, authenticated headers and refresh recovery with fresh trust. Retain all accepted v1 capabilities and browser support.

## Acceptance and boundaries

- A fresh sample SvelteKit application consumes the packed package and completes a direct multi-file handoff with both transports tested. Public API, styles and authentication integration are documented.
- Server routes preserve authenticated share scope, stream limits, size checks and parity with the Laravel control plane. No file, key or SAS data is proxied.
- A clean target host installation passes health, capacity and TLS checks. Migration, rollback and incident procedures are rehearsed with synthetic records.
- Release evidence covers security, performance, reliability, accessibility, supported browsers and support ownership. Unresolved items have a recorded disposition and the owner decides launch.
- No TURN, DERP service, companion agent, multi-party workflow or major protocol redesign is included.
