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
