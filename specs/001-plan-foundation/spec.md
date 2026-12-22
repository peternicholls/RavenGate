# Feature Specification — Sprint 1 foundation and architecture

Branch `main` · 2026-12-22 · Draft · Input “do a detailed planning cycle for Sprint 1”
Scope follows Devdocs/SPRINT-PLAN.md S1-D1–D6 and Devdocs/SprintPhases/001.

## User Scenarios & Testing

### User Story 1 - Account for every commitment (Priority P1)

Product needs a release roadmap before committing capacity. Independently trace a promise from the product brief to a sprint and back.

1. Given a release promise, when a reviewer follows its identifier, then the owner, delivery sprint, acceptance check and release are visible.
2. Given a missing or conflicting assignment, when reviewers reconcile the roadmap, then it stays open until corrected or formally deferred.

### User Story 2 - Decide whether the design is viable (Priority P1)

Engineering and security need evidence before building on assumptions. Independently review the decision pack against a failed connection and an expired approval.

1. Given a restricted network, when a direct path fails, then the study records a safe stop and actionable guidance.
2. Given stale trust evidence, when a peer reconnects after refresh, then the exercise requires both peers to repeat the comparison before any data can flow.
3. Given an inconclusive experiment, when reviewed, then a named follow-up has a deadline and an explicit effect on delivery.

### User Story 3 - Reproduce the starting environment (Priority P2)

A new contributor needs a repeatable starting point. Independently follow the setup guide from a clean checkout.

1. Given a clean machine with documented prerequisites, when setup completes, then both application shells start and automated checks pass locally and in continuous integration.
2. Given an intentionally failing check, when the pipeline runs, then promotion stops.

### User Story 4 - Authorise the next phase (Priority P2)

Delivery leads need an accountable handover after evidence is available. Independently evaluate a sample pack with one missing reviewer.

1. Given any missing approval or blocking risk, when the decision is recorded, then Phase 002 stays on hold.
2. Given complete evidence, when all required reviewers accept the same revision and leads confirm capacity, then the next backlog is eligible to start.

### Edge Cases

Unavailable hosting, unavailable identity provider, denied local storage and absent reviewers must remain visible as evidence gaps. Changed evidence invalidates prior acceptance of the affected package.

## Requirements

### Functional Requirements

- FR-001 Map each product obligation to a stable identifier, phase, sprint, owner and check. Record explicit exclusions with rationale and review point.
- FR-002 Reconcile the governing rules, release boundaries, dependencies and phase completion standards across all eight phases.
- FR-003 Produce twelve decision records covering event delivery, persistence, identity provider, background processing, local recovery, component boundaries, hosting, share completion, browser capabilities, message limits, privacy and delivery. Include alternatives and evidence or a bounded investigation.
- FR-004 Exercise direct connectivity, hosting fit, two-person identity comparison, large-file processing, message limits, durable recovery and lifecycle consistency with positive and failure cases.
- FR-005 Map interception, token misuse, replay, impersonation and quota abuse to controls, owners and negative checks. Cover sensitive data handling.
- FR-006 Rank the complete candidate register and select the top ten risks with accountable owners, measurable triggers, mitigation and contingency.
- FR-007 Provide two reproducible application shells, test harnesses and an automated build and delivery rehearsal without live deployment.
- FR-008 Require engineering, product and security approval plus delivery lead agreement on capacity, dependencies and a ready Phase 002 backlog.

### Key Entities

A commitment links to a release and check. A decision references observations and risks. A control addresses a threat. A review binds the resulting evidence to a revision.

## Success Criteria

### Measurable Outcomes

- SC-001 Independent inventory and trace agree on all clauses and requirement IDs with zero unexplained gaps at exit (FR-001–002).
- SC-002 All twelve decisions and seven studies meet the applicable evidence contract thresholds, with zero unresolved blockers for Phase 002 (FR-003–004).
- SC-003 Every inventoried threat, including all five named classes, has a negative check and all ten risks have triggers and owners (FR-005–006).
- SC-004 A second contributor reproduces both starts and the pipeline demonstrates both pass and fail outcomes (FR-007).
- SC-005 All required roles accept the same package for readiness. Missing approval, stale evidence or a blocking study always produces hold (FR-008).

## Decision rules

The [evidence contract](contracts/evidence.md) controls the handover. Apply the [PRD §8.2 matrix](../../Devdocs/PRD.md) to both releases. A single failed comparison stops the attempt. Test the proposed third-failure share lock and whole-manifest closure separately. Neither proposed rule is approved by this specification.

Additional acceptance scenarios for US2 and US4

- Given a two-file share, when only one file verifies, the share remains active. A missing final report never establishes completion.
- Given distinct attempts and repeated reports by both parties, count one failed comparison per attempt and test the lock boundary, unlock, regeneration and expiry.
- Given an unavailable issuer, when the team records a later provider trial, the identity interface must still be agreed before Phase 002.
- Given a failed critical study, a fully signed package still returns HOLD. Given a shortfall in reviewer capacity, move the review date and retain the unresolved work.

## Assumptions

Two working weeks. Reviewers, representative test environments and lead capacity require confirmation. Excludes production transfer, final interface design, relay services and Phase 002 implementation.
