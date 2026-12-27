# Implementation plan — Add-on and handover

[Specification](spec.md) · [Integration contract](contracts/addon.md) · [Release contract](contracts/release.md)

## Design

Extract a supported public API from the existing SvelteKit implementation. Keep the transfer engine and browser controller independent of application routes. Export typed stores and accessible components. Package only build output, types, approved assets and documentation. Supply SvelteKit `+server.ts` adapters for signaling to the authoritative Laravel control plane. Keep the server-side adapter thin and same-origin, with bounded streaming and authenticated requests. Preserve the existing PHP deployment target.

Test the packed archive in a separate clean SvelteKit application. Verify public exports, type checking, SSR safety, browser hydration and both signaling transports. Review dependencies and package contents. Keep secrets, local identity fixtures and generated test data out of the archive.

## Operations

Extend the hosted runbook with migration and restore steps, worker budgets, cleanup, provider setup, alert ownership and incident escalation. Define measurable service objectives for signaling availability and transfer success, with explicit denominators and privacy constraints. Operators cannot independently observe file integrity, so report receiver attestations as such. Set alert thresholds after measuring the target host; rehearse alert and rollback paths.

## Verification

Run the release matrix against the intended host and browser versions. Check clean links in source, comments, generated documentation and package contents. Record evidence and gaps against every requirement. An owner decision is required for release and any accepted deferrals. Prepare the post-launch backlog from measured issues and support feedback.

## Dependencies

Accepted Phases 001–007 and an owner release decision are required. The v1 gate remains a separate earlier milestone. This plan grants no deployment or release authority.

## Requirement trace

| Source | Tasks and acceptance |
|---|---|
| FR-ADDON-001 | T008-01..03/06: clean packed install and public stores and components |
| FR-ADDON-002..003 | T008-04/05/06: authenticated bounded stream and polling parity |
| FR-ADDON-004 | T008-07: clean source and package links |
| FR-TAILNET-006; VER-V15-004 | T008-09/12: absence of companion agent and relay |
| NFR-OPS-001..005 | T008-08/10/11: host limits, operational measures and procedures |
| NFR-SEC-001..004, 006..007; VER-V15-001..003 | T008-08/09/11/13: release evidence, integrity and security review |
| PRD §14 | T008-12/13: dated owner dispositions and backlog |
