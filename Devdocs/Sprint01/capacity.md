# Sprint 01 capacity and owner responsibilities

Task: T002 · Phase 1 Setup · Status: complete (owner-confirmed)
Owner: Peter Nicholls, confirmed 2026-12-22.

## Single-owner operating model

The project has one person doing the work. Peter owns delivery, product, engineering, security, identity, evidence preparation and review responsibilities. These are responsibility areas for one owner, not separate staff positions or approval queues.

The owner works sequentially through the task dependencies. `[P]` markers identify tasks that can be separated by file or prerequisite; they do not imply concurrent staffing. Technical studies that require another endpoint or human participants will record the actual participants and setup as test inputs.

## Capacity basis

The current planning estimate is 240 focused hours (30 eight-hour days), including 48 hours reserved for setup delays and repeats. For one owner, this is roughly six focused working weeks before calendar delays. Estimates are not observed throughput. Reforecast after the initial timed sample and at the end of each work week. Move the gate if remaining work exceeds available time.

Sprint 1 evidence and decisions are checked by the owner using the documented validator, negative fixtures, source cross-checks and explicit challenge passes.

## Checkpoints

| Checkpoint | Owner action | Outcome |
|---|---|---|
| Initial sample | Time ten requirement clauses, one browser cell and the host profile. | Update the effort forecast and available dates. |
| Weekly | Compare remaining tasks, evidence gaps and focused hours available. | Keep the date or move the gate with reason. |
| Package freeze | Recompute the source inventory and digests, run the validator and negative fixtures, inspect carry-forwards, then record the owner decision. | READY only when the contract passes; otherwise HOLD with owners and next steps. |

All responsibility-area decisions are recorded in the same package by the owner. A changed input invalidates the prior package decision and requires a refreshed freeze and owner decision.

## T037 · Phase 002 reconciliation, 2026-12-22

**Initial assessment, superseded by [owner decisions](#owner-decisions).** This is a planning assessment for Peter Nicholls.
Actual capacity agreement and the decision on frozen evidence belong to T039.

[Ten estimates](phase002.csv) assume one person implementing and testing sequentially.
S2 needs 80 focused hours and S3 needs 72. At eight focused hours per day that is
19 days before repeats. Using the same 20% reserve fraction as T002 would require
190 available hours including 38 reserved. The 240 hours above cover Sprint 1.
No S2–3 allocation or dated availability is confirmed. Keep the start date open.
At the next weekly review Peter should compare available hours with remaining
effort, add time for unresolved prerequisites and move the review if short.

### G10 and execution order

Each row depends on the preceding row after S2-D1. All inherit the entry hold.
The following checks describe future acceptance, with no runtime credit today.

| Rows | Dependency and review |
|---|---|
| S2-D1 | Require Phase 001 exit and target migration rights. Rehearse schema upgrade, rollback and reapply. Establish the principal interface before opening either transport. |
| S2-D2–3 | Check configuration and replacement before fallback. Publish the browser contract for cursor, resync, reconnect and carrier parity. |
| S2-D4–5 | Add the error taxonomy and byte/count tests. Keep both carriers isolated until validation passes. |
| S3-D1–2 | Exercise shared quotas and replay across reconnects before enabling integration. |
| S3-D3–4 | Test per-pair throttling separately from aggregate share locking. |
| S3-D5 | Reconcile observability with controlled failures and rehearse the worker runbook before S4. |

S4 mapping checked against [the sprint plan](../SPRINT-PLAN.md) and
[ADR 006](../adr/006-boundaries.md). In isolated tests bind issuer, subject,
session expiry, share membership and role. Fail startup if production enables
fixtures. S4-D1/D2 replace the fixture with verified OIDC for both parties and
verified claims. S4-D3/D4 must repeat create, join, send, subscribe, reconnect
and lockout tests with missing, expired, cross-share and wrong-role identities.
Require zero unauthorised transitions or deliveries and verified reauthentication
after lockout. No anonymous production path. Issuer selection remains open.

### Evidence and next review

Peter owns each action below. Preserve [risk deadlines and contingencies](risks.csv).
Reassess at the next weekly checkpoint and before any handover.

- G1–3 and G9. [Baseline](baseline.md), [trace](evidence/trace.md),
  [roadmap](roadmap.md), [boundaries](boundaries.md) and [applicability](applicability.csv)
  are available. Trace validation and negative fixtures passed again for this review.
  Recheck exact inputs and coverage at freeze.
- G4–5. Eleven of twelve ADRs exist. T018 remains deferred by [owner direction](setup.md)
  until identity work. Record the two-option decision or bounded trial before claiming
  G4. Repeat [H1](evidence/H1.md) on an authorised host with migration rights before
  S2 entry. Complete the [B1 matrix](evidence/B1.md), [participant U1](evidence/U1.md),
  [T013 framing](evidence/F2.md) and [T014 durable recovery](evidence/F3.md) before
  claiming full study acceptance. Preserve [F1 projection limits](evidence/F1.md)
  and [F4 tabletop scope](evidence/F4.md).
- G6–7. [Risk review](evidence/risks.md) leaves host and database exposure open.
  Revisit privacy before collecting real data. [Local CI](evidence/CI.md) passed
  within its local scope only.
- G8 and G10. Confirm hours, sequencing and entry evidence before changing any
  row to ready. G11–12 await Phase 7 inventory and owner review. The
  [synthetic rehearsal](evidence/gate.md) grants no approval.

## Owner decisions

Peter Nicholls approved all six decisions on 2026-12-22. These supersede
the initial T037 scheduling assessment above. Peter owns each follow-up.
The [amended contract](../../specs/001-plan-foundation/contracts/evidence.md)
governs local exit. T038 and T039 were completed for the previously frozen
package. The corrected package requires a refreshed freeze and owner decision.

| ID | Agreed scope and evidence | Restriction and clearing condition |
|---|---|---|
| D1 | Use [Docker H1](evidence/H1.md) and the [disposable database](setup.md) for development. | At deployment preparation repeat H1 on the selected host and verify proxy, worker reserve, migration rights, transactions and rollback before deployment (R001/R006). |
| D2 | Use 64 KiB provisionally for the complete test frame based on [F2](evidence/F2.md). | T013 stays open until S7 tests actual frames in both directions across supported pairs under [ADR 010](../adr/010-framing.md). No production default change. |
| D3 | Carry [partial F3](evidence/F3.md) into Phase 005. | Complete T014 interruption, durable write, refresh and range recovery tests before accepting recovery. |
| D4 | Defer T018 and issuer selection per [setup](setup.md). Use [ADR 006](../adr/006-boundaries.md) now. | At Phase 003 entry score two issuers and record ADR 003 before S4 OIDC integration. No production fixture or anonymous access. |
| D5 | Adopt 152 focused hours plus 38 reserve, 190 total, without dates. | Reforecast weekly. Reconcile any shortfall before committing dates. |
| D6 | Documented later-stage gaps permit local Phase 002 work after the accepted Phase 001 local handover. | Retain [B1](evidence/B1.md) network coverage and [U1](evidence/U1.md) participant checks before corresponding connectivity and usability acceptance. Preserve [risk restrictions](risks.csv). A corrected package requires a refreshed T038 freeze and T039 owner decision before it replaces the accepted revision. |
