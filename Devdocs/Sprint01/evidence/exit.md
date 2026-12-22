# T038 local exit audit · 2026-12-22

Peter Nicholls owns every decision. This audit covers planning and the local
environment. The [amendment](../../../specs/001-plan-foundation/contracts/evidence.md)
sets the exit criteria. The original sprint status and T001 pins are historical.
The four governing inputs still match the C03 re-pin in [baseline](../baseline.md).

## Six deliverables

| Sprint item | Evidence and finding | Remaining decision |
|---|---|---|
| D1 · SC-001 | [Trace](trace.md) reconciles 195 IDs and 195 obligations. [Applicability](../applicability.csv) covers CHK001–064. | Review corrected schedule and [version boundaries](../boundaries.md). Matching IDs alone cannot establish clause completeness. |
| D2 · SC-001/002 | [Constitution](../../../.specify/memory/constitution.md) through 1.3.0 and C01–03 adoption are pinned. | Keep phase order, direct-only infrastructure and bilateral trust gates. |
| D3 · SC-002 | ADRs 001–002 and 004–012 exist. D4 of the [owner decisions](../capacity.md#owner-decisions) supplies the twelfth disposition. [ADR 006](../../adr/006-boundaries.md) bounds test principals. | T018 remains deferred. See study restrictions below. |
| D4 · SC-003 | [Threats](../threats.md) T01–11 cover interception, token misuse, replay, impersonation and quota abuse. [Ten controls](../controls.csv) have negative cases and outcomes. Fixed CSV quoting in CT-005 and CT-007. | Runtime checks remain open at the respective implementation gates. |
| D5 · SC-004 | [T034](CI.md) records clean frontend and backend HTTP 200, locked builds, failed check without bundle, corrupt archive rejection and rollback. No changes to application sources since that evidence. | Local results only. T038 inspected evidence without repeating the Mac run. |
| D6 · SC-003 | [Register](../risks.csv) contains 13 ranked risks with ten prioritised, triggers, owners, mitigation, contingency, deadline and evidence. T034 mitigates R013 locally. | Reopen R013 on regression. |

## Carry-forwards

Peter owns R001–013. Use the register for scheduled review dates and the following
gates for acceptance. Reforecast at the weekly checkpoint.

- R001/R006 require [H1](H1.md) on the target host and migration rehearsal before deployment. Docker covers local development.
- R002/T013 requires [F2](F2.md) in both directions at S7. Keep 64 KiB provisional. R004/T014 requires [F3](F3.md) durable recovery in Phase 005.
- R003/R010 require [F1](F1.md) dependency assurance before production integration and measured large-file performance before the scale claim.
- R005 requires [F4](F4.md) runtime race tests before Phase 003 acceptance. R007 requires issuer scoring at Phase 003 entry. R012 requires privacy lifecycle decisions before OIDC or production collection.
- R008 requires the broader [B1](B1.md) matrix before v1. R009 requires unaided [U1](U1.md) before production UX acceptance. R011 requires runtime abuse and redaction checks at Phase 002/003 security acceptance.

## Decision readiness

SC-005 was satisfied for local Phase 002 development by the 2026-12-22 owner
decision in [reviews.md](../reviews.md) for the previously frozen package. The
corrected candidate requires a fresh owner decision. The [roadmap](../roadmap.md) assigns
VG-1–5 and the [backlog](../phase002.csv) orders ten local tasks within 152
hours plus 38 reserve. [Rehearsal](gate.md) passed 27 synthetic cases. This
decision does not accept deployment, production or release readiness. Any
change to the reviewed inputs requires a refreshed freeze and owner decision.

Local Markdown targets and anchors were checked. Loopback details were removed
from the CI report. The evidence scan checks common address, SDP and credential
patterns. It cannot detect every sensitive value. No external links were fetched.

Recheck from the repository root with Python 3.

```sh
python3 specs/001-plan-foundation/validate.py --self-test
python3 specs/001-plan-foundation/validate.py
python3 scripts/rehearse-gate.py
python3 scripts/verify-sprint01.py
```
