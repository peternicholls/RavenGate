# Feature Specification — Sprint 1 foundation and architecture

Branch `001-plan-foundation` · 2026-12-22 · Corrected local handover candidate; fresh owner decision pending · Input “do a detailed planning cycle for Sprint 1”
Scope follows Devdocs/SPRINT-PLAN.md S1-D1–D6 and Devdocs/SprintPhases/001.

## User Scenarios & Testing

### User Story 1 - Account for every commitment (Priority P1)

The project owner needs a release roadmap before committing capacity. Trace every promise from the product brief to a sprint and back.

1. Given a release promise, when the owner follows its identifier, then the owner, delivery sprint, acceptance check and release are visible.
2. Given a missing or conflicting assignment, when the owner reconciles the roadmap, then it stays open until corrected or formally deferred.

### User Story 2 - Decide whether the design is viable (Priority P1)

The owner needs evidence before building on assumptions. Check the decision pack against a failed connection and an expired approval.

1. Given a restricted network, when a direct path fails, then the study records a safe stop and actionable guidance.
2. Given stale trust evidence, when a peer reconnects after refresh, then the exercise requires both peers to repeat the comparison before any data can flow.
3. Given an inconclusive experiment, when reviewed, then a named follow-up has a deadline and an explicit effect on delivery.

### User Story 3 - Reproduce the starting environment (Priority P2)

The project owner needs a repeatable starting point. Follow the setup guide from a clean checkout.

1. Given a clean checkout with documented local prerequisites, when setup completes, then both application shells start and automated checks pass through the Mac Studio's local CI script. No hosted CI service is required for this criterion.
2. Given an intentionally failing check, when the pipeline runs, then promotion stops.

### User Story 4 - Authorise the next phase (Priority P2)

The project owner needs an accountable handover after evidence is available. Evaluate a sample pack with one missing or stale decision.

1. Given any missing owner decision or blocking risk, when the owner records the outcome, then Phase 002 stays on hold.
2. Given complete evidence, when the owner records acceptance of the same revision and confirms capacity, then the next backlog is eligible to start.

### Edge Cases

Unavailable hosting, unavailable identity provider, denied local storage and unavailable evidence and capacity must remain visible as gaps. Changed evidence invalidates prior acceptance of the affected package.

## Requirements

### Functional Requirements

- FR-001 Map each product obligation to a stable identifier, phase, sprint, owner and check. Record explicit exclusions with rationale and review point.
- FR-002 Reconcile the governing rules, release boundaries, dependencies and phase completion standards across all eight phases.
- FR-003 Produce twelve decision records covering event delivery, persistence, identity provider, background processing, local recovery, component boundaries, hosting, share completion, browser capabilities, message limits, privacy and delivery. Include alternatives and evidence or a bounded investigation.
- FR-004 Exercise direct connectivity, hosting fit, two-person identity comparison, large-file processing, message limits, durable recovery and lifecycle consistency with positive and failure cases.
- FR-005 Map interception, token misuse, replay, impersonation and quota abuse to controls, owners and negative checks. Cover sensitive data handling.
- FR-006 Rank the complete candidate register and select the top ten risks with accountable owners, measurable triggers, mitigation and contingency.
- FR-007 Provide two reproducible application shells, test harnesses and an automated build and delivery rehearsal without live deployment.
- FR-008 Require the owner to record engineering, product and security criteria plus capacity, dependencies and Phase 002 backlog readiness.

### Key Entities

A commitment links to a release and check. A decision references observations and risks. A control addresses a threat. An owner decision binds the resulting evidence to a revision.

## Success Criteria

### Measurable Outcomes

- SC-001 The obligation inventory and trace cover all clauses and requirement IDs with zero unexplained gaps at exit (FR-001–002).
- SC-002 Account for twelve decisions and seven studies under the amended local handover criteria, with zero unresolved blockers for local Phase 002 work (FR-003–004).
- SC-003 Every inventoried threat, including all five named classes, has a negative check and all ten risks have triggers and owners (FR-005–006).
- SC-004 The owner reproduces both application starts from a clean checkout and the Mac Studio local CI script demonstrates passing checks and a failing check that blocks packaging (FR-007).
- SC-005 The owner accepts the same package for readiness across the required responsibility areas. Missing criteria, stale evidence or a blocking study always produces HOLD (FR-008).

## Decision rules

The [evidence contract](contracts/evidence.md) controls the handover. The previously frozen package was accepted for local Phase 002 development; this corrected candidate requires a fresh owner decision. Deployment and release gates remain separate. Apply the [PRD §8.2 matrix](../../Devdocs/PRD.md) to both releases. A single failed comparison stops the attempt. Test the third-failure share lock and whole-manifest closure separately under Constitution 1.3.0.

Additional acceptance scenarios for US2 and US4

- Given a two-file share, when only one file verifies, the share remains active. A missing final report never establishes completion.
- Given distinct attempts and repeated reports by both parties, count one failed comparison per attempt and test the lock boundary, unlock, regeneration and expiry.
- Given an unavailable issuer, when the owner records a later provider trial, the identity interface must still be agreed before Phase 002.
- Given a failed critical study, owner approval still returns HOLD. Given a capacity shortfall, move the review date and retain the unresolved work.

## Assumptions

Single-owner execution. Representative test environments and available capacity require confirmation. Excludes production transfer, final interface design and relay services. The accepted handover authorises local Phase 002 development only.
