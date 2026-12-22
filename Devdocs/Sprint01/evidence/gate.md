# T036 · SC-005 decision rehearsal

2026-12-22 · Python 3.14.11 · local synthetic records only. From the checkout root run
`python3 scripts/rehearse-gate.py`. Exit zero requires all expected outcomes.
The script checks the actual CSV structure, order and hours separately. It models
reviewed evidence as presence flags and a synthetic single-file inventory.
It never writes reviews or validates the contents of a real evidence package.

| Independent change from complete sample | Expected | Observed |
|---|---|---|
| All records, ten ready rows, one current owner covering every responsibility | READY | 1 READY |
| Remove individually G1 pins, G2 adoption, G3 trace, G4 ADRs, G5 studies, G6 risk review | HOLD each | 6 HOLD |
| Remove individually G7 CI, G8 capacity, G9 roadmap, G10 backlog, G11 manifest, G12 reviews | HOLD each | 6 HOLD |
| Omit engineering, product, security or capacity and sequence separately | HOLD each | 4 HOLD |
| Reject product decision | HOLD | 1 HOLD |
| Change input, edit manifest or refreeze changed bytes while retaining old decisions | HOLD each | 3 HOLD |
| Fail H1 despite approvals, leave deferral unowned or omit last ready row | HOLD each | 3 HOLD |
| After amendment, documented host deferral with local evidence | READY for local work | 1 READY |
| Omit clearing test or fail local H1 despite deferral | HOLD each | 2 HOLD |

Initial 24/24 matched. Amended run 27/27 matched. No exceptions. The paired gate numbers follow the order in
[the contract](../../../specs/001-plan-foundation/contracts/evidence.md).
A HOLD calls for advice and correction. Continue independent work under
[protocol §6](../protocol.md). Only the owner can accept a real frozen revision.
See [actual dependencies](../capacity.md) before scheduling handover.
