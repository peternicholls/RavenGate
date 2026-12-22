# Phase 007 — UX, Diagnostics, and Browser Support Execution

## Objective

Deliver production-grade usability and supportability, including clear diagnostics for direct-only networking constraints and policy-enforced user education.

## Scope

- Pre-flight network diagnostics and actionable guidance.
- Tailnet Mode opt-in UX and the mandatory DERP disclosure.
- Failure-state UX coverage across signaling, ICE, SAS, integrity, and resume paths.
- Browser support policy execution and compatibility gating.
- Rate-limit and abuse-control messaging and telemetry feedback loops.

## In-Scope Workstreams

1. **Pre-flight and readiness UX**
   - Implement pre-transfer checks for connectivity and expected direct-path viability.
   - Provide user-readable explanation of no-TURN behavior and implications.
   - Flag likely blocking conditions before transfer initiation where possible.
2. **Failure and recovery UX**
   - Implement clear state-specific error messages with next-step guidance.
   - Differentiate recoverable vs terminal failures for user decision-making.
   - Provide reconnect and resume progress indicators and confidence signals.
3. **Browser policy and compatibility operations**
   - Enforce support matrix rules for primary vs best-effort browsers.
   - Capture compatibility telemetry by browser/version/network profile.
   - Implement known-limit warnings for constrained environments.
4. **Video-oriented UX knobs and controls**
   - Expose chunk/buffer behavior options appropriate for large media workflows.
   - Preserve safe defaults while allowing controlled tuning for power users.
   - Provide guardrails against settings that harm stability or integrity.
5. **Tailnet Mode UX** *(v1 scope — delivered at the v1.0 release gate)*
   - Implement Tailnet Mode as an explicitly opt-in connectivity enhancer, off by default (FR-TAILNET-001).
   - Show the mandatory PRD §6.2 DERP disclosure to both parties before the transfer begins (FR-TAILNET-002).
   - Never claim a guaranteed direct path or the absence of DERP relay (FR-TAILNET-003).
   - Provide Tailnet IP display and same-tailnet pre-flight guidance (FR-TAILNET-004).

## Out of Scope

- New transport mechanisms beyond direct WebRTC constraints.
- Mobile-native feature parity commitments.
- Companion agent / Tailnet Direct (deferred — see FR-TAILNET-006).

> **Release-gate note.** The working `/test-network` page, ICE failure UX, the no-TURN disclosure, browser-support gating, and Tailnet Mode UX are v1 commitments (PRD §11.1–§11.3, §6.4) and are delivered at the **v1.0 release gate** between Phase 005 and Phase 006, not in this phase's later position in the sequence. The remainder of this phase follows afterwards. See `/Devdocs/SPRINT-PLAN.md`.

## Deliverables

- Comprehensive UX treatment for happy path and failure modes.
- Browser compatibility handling aligned to PRD support policy.
- Operational telemetry loops supporting ongoing UX and reliability tuning.

## Dependencies

- The v1.0 gate work depends on the baseline transfer stack from Phases 003–005. The remaining Sprint 12 work depends on Phase 006 as well.
- Owner acceptance of product copy and policy for trust and no-relay messaging.

## Exit / Acceptance Criteria

- Users can understand why a transfer failed and what actions are possible next.
- Browser gating and compatibility messaging are consistent with policy.
- Tailnet Mode disclosure is present, and no copy overstates guaranteed directness.
- Pre-flight diagnostics reduce avoidable failed transfer attempts.
- UX meets accessibility and clarity standards for core flows.

## Primary Risks

- Overly technical messaging reducing usability for non-technical users.
- Browser variance creating inconsistent expectations across peers.
- UX complexity from too many advanced controls.

## Definition of Done

- UX and diagnostics are validated through representative scenario walkthroughs.
- Support policy is implemented in-product and documented.
- Launch blockers tied to user comprehension and failure handling are closed.
