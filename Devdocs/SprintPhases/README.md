# RavenGate Sprint Phase Specifications

This directory decomposes `/Devdocs/PRD.md` into implementable sprint phases, numbered from `001` onward.

## Governance Documents

- **Constitution**: `/.specify/memory/constitution.md` — authoritative project principles and constraints
- **Requirements**: `/Devdocs/REQUIREMENTS.md` — traceable requirement decomposition with IDs and phase mapping
- **Sprint Plan**: `/Devdocs/SPRINT-PLAN.md` — 13-sprint execution plan with timelines and dependencies
- **Checklist**: `/Devdocs/checklists/requirements.md` — requirements-quality review checklist

## Phase Sequence

> **Current status (2026-12-26):** The previously frozen Phase 001 package was accepted for **local Phase 002 development**. The corrected package is awaiting a fresh owner decision. Phase 002 was accepted for continued local development on 2026-12-23 ([review](../Phase002/reviews.md)) and merged in [PR #6](https://github.com/peternicholls/RavenGate/pull/6). The [private beta](../Beta/README.md) now implements 003–005 and the v1-critical interface locally. See [coverage](../Beta/coverage.md) for the remaining host, browser and owner gates. The remaining 006–008 work has separate plans under [specs](../../specs/). Phase 001's broader evidence gaps and carry-forwards remain tracked in `Devdocs/Sprint01/`.

1. [001 — Full Scope Research & Program Definition](./001-full-scope-research-and-program-definition.md)
2. [002 — Platform Foundations & Signaling Control Plane](./002-platform-foundations-and-signaling-control-plane.md)
3. [003 — Identity, Approval Gate, and Share Lifecycle](./003-identity-approval-gate-and-share-lifecycle.md)
4. [004 — Direct WebRTC Data Plane MVP](./004-direct-webrtc-data-plane-mvp.md)
5. [005 — Resumability, Storage, and Reliability Hardening](./005-resumability-storage-and-reliability-hardening.md)
6. [006 — Security Hardening: App-Layer E2EE (v1.5)](./006-security-hardening-app-layer-e2ee-v1-5.md)
7. [007 — UX, Diagnostics, and Browser Support Execution](./007-ux-diagnostics-and-browser-support-execution.md)
8. [008 — SvelteKit Add-on, Release Readiness, and Operational Handover](./008-sveltekit-addon-release-readiness-and-operational-handover.md)

## PRD Coverage Map

- Product overview and goals: 001–002
- Trust model and signaling: 002–003
- WebRTC data plane and protocol envelopes: 004
- Tailnet scope, UI, and deferred items: 001, 004, 007, 008
- Encryption and nonce specification: 006
- Resumability and storage: 005
- Browser support, abuse controls, UX, and video UX knobs: 007
- SvelteKit add-on and launch-stage open questions: 008

## Requirement Traceability

Every PRD section is decomposed into traceable requirements in `/Devdocs/REQUIREMENTS.md`. The traceability matrix (Section 7 of that document) maps each sprint phase to the requirement IDs it implements. Use this mapping when generating feature specs, plans, and tasks via the speckit workflow.
