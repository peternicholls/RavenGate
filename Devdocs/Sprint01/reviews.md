# T039 · Phase 001 decision history

## 2026-12-22 · Corrected candidate · READY for local development

[Manifest](manifest.md) SHA-256 `d90360d4f58df72b8ac7db3cac85e443b573921769cb8fb481036ae704e5f601`

Peter Nicholls accepted this exact corrected candidate for local Phase 002 development. This decision supersedes the pending state for this candidate and does not alter the earlier decision history.

| Responsibility | Owner decision |
|---|---|
| Engineering | Accepted the Docker profile, isolated test principals and documented study limits for local work. |
| Product | Accepted the revised trace, roadmap and v1/v1.5 boundaries. |
| Security | Accepted the controls and residual risks for local work, retaining the documented carry-forwards. |
| Capacity and sequence | Approved S2 followed by S3: 152 focused hours plus 38 reserve, 190 total, with no fixed dates. Capacity will be reviewed weekly and deferred items at their recorded gates. |

Deployment, production acceptance and release remain subject to their own gates. Any change to a frozen input requires another freeze and owner decision.

## 2026-12-22 · awaiting owner review

[Manifest](manifest.md) SHA-256 `ffe94b1ed0bd7172326295b30ec4043152c734e6feb9cc5ee64a26bcd2a64859`

**HOLD pending review.** This is the contract default. Peter Nicholls has
neither accepted nor rejected this frozen revision. The earlier six decisions
set scope and capacity assumptions. They predate the freeze.

| Responsibility | Review requested from Peter Nicholls | Decision |
|---|---|---|
| Engineering | [Local evidence and study limits](evidence/exit.md#six-deliverables), Docker and test-only principals | Open |
| Product | [Release boundaries](boundaries.md), [revised trace](evidence/trace.md) and [roadmap](roadmap.md) | Open |
| Security | [Control matrix](controls.csv), [residual risks](risks.csv) and [carry-forwards](evidence/exit.md#carry-forwards) | Open |
| Capacity and sequence | [S2 then S3](phase002.csv), 152 focused hours plus 38 reserve without dates | Open |

Next review is Peter's decision on this digest before S2-D1. Recompute the
inventory and compare the digest first. Append dated decisions and reasons.
READY authorises local handover only. Any rejection or stale input preserves HOLD.

## 2026-12-22 · T039 complete · READY for local development

Peter Nicholls approved [the frozen manifest](manifest.md) SHA-256
`ffe94b1ed0bd7172326295b30ec4043152c734e6feb9cc5ee64a26bcd2a64859`.
All 166 inputs matched on recheck. This decision supersedes the pending HOLD
above and closes Phase 001 under the [local handover criteria](../../specs/001-plan-foundation/contracts/evidence.md).

| Responsibility | Owner decision |
|---|---|
| Engineering | Accepted the Docker profile, isolated test principals and documented study limits. |
| Product | Accepted the revised trace, roadmap and v1 and v1.5 boundaries. |
| Security | Accepted the controls and residual risks for local work with the [carry-forwards](evidence/exit.md#carry-forwards) retained. |
| Capacity and sequence | Approved S2 then S3 with 152 focused hours and 38 reserve, 190 total without fixed dates. |

[Phase 002](phase002.csv) may begin locally with S2-D1. Deployment and release
remain subject to their own checks. Peter will review capacity at the next weekly
checkpoint and each deferred item at its recorded gate.
