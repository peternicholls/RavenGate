# Sprint 01 evidence protocol

Task: T004 · Phase 2 Foundations · Status: **approved by owner**. Thresholds, redaction, privacy limits and hold rules are approved (2026-12-22). The evidence contract rule 5 was amended to match section 6 (owner choice, 2026-12-22).

Written for: the engineering and security owners, who approve the rules before any study runs. Authority: [evidence contract](../../specs/001-plan-foundation/contracts/evidence.md), [evidence model](../../specs/001-plan-foundation/data-model.md) and [research briefs](../../specs/001-plan-foundation/research.md). Baseline: [baseline.md](baseline.md).

## 1. Synthetic fixtures

- Use synthetic IDs only, such as `share-S01`, `peer-A` and `peer-B`. No real person, account or provider identity.
- Use disposable local storage only. Delete it after each run.
- File inputs are generated, not sourced. Use fixed sizes from the research briefs (for example 64 MiB and 1 GiB for F1). Record the generator and seed.
- No production transfer, production endpoint or live credential is authorised (research.md, F1–F3).
- The synthetic principal is a test-only fixture. It must not bind in production mode, and startup must fail if fixture binding is enabled in production (plan.md).

## 2. Redaction

Exclude from every report, log, CI artifact and evidence file:

- raw SDP, ICE candidates, IP addresses and ports;
- tokens, keys, secrets, session values and credentials;
- message bodies, file content and file names taken from real users;
- personal claims from any identity provider.

Reviewer checks before publication: search each sanitised summary for IPs, token-like strings and SDP markers. A failed search blocks publication of that run.

## 3. Evidence fields

Every run is saved under `evidence/` as a sanitised summary with these fields, matching the Run record in data-model.md:

| Field | Content |
|---|---|
| Run ID | Experiment ID and attempt number. Prior attempts are kept. |
| Revision | Candidate revision (`f8e1111…` at baseline) plus input manifest digest. |
| Environment | Host or device, OS, browser build, runtime versions. |
| Synthetic input | Generator, seed, sizes. |
| Expected result | Threshold from the research brief. |
| Observed result | Counts, percentiles, errors, cursor gaps, repeats. No raw values that could identify a peer. |
| Exceptions | Any deviation, retry or skipped case, with reason. |
| Disposition | pass, fail or inconclusive. |
| Operator and date | Role and date. Synthetic operator ID if needed. |

A missing observation cannot pass. Unknown limits mean inconclusive (research.md, H1).

## 4. Thresholds (approved by owner, 2026-12-22)

These come from research.md. The owner approved them as written, before any run.

| Study | Pass requires |
|---|---|
| H1 · transport | Ordinary request p95 ≤ 1 s; event p95 ≤ 2 s; no lost or double-applied events; no failed ordinary probe; peak stream occupancy ≤ W − R; R ≥ 1; C = 2S ≤ W − R. |
| B1 · connectivity | Per production Chrome/Edge: LAN 3/3 and consumer 2/3, each success within 30 s. Per Firefox: LAN 3/3 and consumer ≥ 1/3. Safari reported separately with no reliability promise. Blocked cells: 3/3 safe stops with guidance. |
| U1 · walkthrough | All participants identify peer, sender approval, bilateral comparison and valid start unaided. Zero unsafe starts. |
| F1 · digest and UI | Equal whole-file digests; incremental working memory ≤ 128 MiB above baseline (proposed); UI probe p95 ≤ 100 ms; cancellation within 1 s. |
| F2 · frame limits | A permitted common size per pair is documented, or the study is held. Unsupported sizes are marked unusable. |
| F3 · recovery | Only one writer; only durable validated ranges advertised; safe restart with disclosed degradation. |
| F4 · trust tabletop | One authoritative transition per transaction; no resurrection; no peer event closes a share. |

## 5. Privacy limits

- Audit records: event, timestamp and share-ID hash only.
- Synthetic study data: retention unlimited (owner decision, 2026-12-22).
- Deletion event: not required yet (owner decision).
- Backup expiry: indefinite for now (owner decision).
- Executor: owner or an agent (owner decision).
- Synthetic studies stay anonymous. No study collects personal data.
- Real-data retention is out of scope for Sprint 1, since no real data is collected.

## 6. Hold rules

- RECORD, ADVISE, and MOVE FORWARD is the default outcome (evidence contract, rule 5).
- Missing input, unsupported mandatory capability, inconclusive or failed required case → blocks the affected gate only in so far as there is not more work that can continue with out explicitly missing input. The run is recorded and the next gate can proceed.
- A safe Safari observation or an unsupported optional size needs a documented limitation and a safe path before it can pass.
- A stale digest or missing role returns HOLD and ADVISE.
- Prior attempts are preserved. A rerun does not replace a failed attempt.

## 7. Agreement

| Role | Holder | Decision | Date |
|---|---|---|---|
| Engineering concurrence | Peter Nicholls | Pending (only section 4 thresholds approved so far) | — |
| Security concurrence | Peter Nicholls | Redaction confirmed (section 2); privacy limits decided (section 5) | 2026-12-22 |
| Threshold approval | Peter Nicholls | Approved ("looks good so far") | 2026-12-22 |
| Redaction checks | Peter Nicholls | Confirmed | 2026-12-22 |
| Hold rules | Peter Nicholls | Approved (section 6 as edited); evidence contract rule 5 amended to match | 2026-12-22 |
| Retention periods | Peter Nicholls | Decided as section 5 (synthetic unlimited, indefinite backups, no deletion event yet, executor owner or agent) | 2026-12-22 |

Owner note: all roles are held by one person, so these approvals are self-approvals. The limit is recorded in capacity.md.

## Open items for the owner

1. None open for T004. Note: spec.md and tasks.md T039 still describe HOLD outcomes for failed critical studies and the final review. Decide whether those need wording changes when the review runs.
