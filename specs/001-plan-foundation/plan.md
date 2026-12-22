# Implementation Plan — Sprint 1 foundation and architecture

2026-12-22 · Git branch 001-plan-foundation · Speckit feature 001-plan-foundation · [Specification](spec.md) · Baseline d4630c7

## Summary

Prepare one reviewable decision on whether Phase 002 can start. The first useful increment is the reconciled product map. Complete it alongside isolated technical studies and clean application shells. The final decision depends on evidence from all three streams. The previously frozen package was **READY for local Phase 002 development** under the owner amendment in the [evidence contract](contracts/evidence.md); this corrected candidate requires a fresh owner decision. Deployment, production acceptance and release remain subject to their own gates. The [finding register](findings.md) maps the review to acceptance evidence.

Read [discovery briefs](research.md), [evidence model](data-model.md), [review contract](contracts/evidence.md), [validation guide](quickstart.md) and [work breakdown](tasks.md). Authority comes from [.specify/memory/constitution.md](../../.specify/memory/constitution.md), [PRD](../../Devdocs/PRD.md), [requirements](../../Devdocs/REQUIREMENTS.md), [sprint plan](../../Devdocs/SPRINT-PLAN.md) and [Phase 001](../../Devdocs/SprintPhases/001-full-scope-research-and-program-definition.md).

## Technical Context

Web application with strict TypeScript, SvelteKit and Laravel PHP. Proposed tooling is npm, Composer, Vitest, PHPUnit and a local CI script on the Mac Studio (no GitHub Actions or hosted CI). Select supported versions against the actual PHP host and local CI environment on day 1, record exact versions and commit lockfiles during execution. Use disposable local test storage only. No provider account, database service or deployment secrets needed for shell checks.

Shared PHP hosting without persistent daemons. Browser tiers follow the current constitution. Size concurrency from real worker capacity. Measure event delivery, direct ICE outcomes and safe trust decisions under [H1/B1/U1](research.md). No throughput claim or production data in Sprint 1.

## Constitution Check

| Rule | Before design | After design |
|---|---|---|
| I Direct only | No relay infrastructure | B1 uses STUN only. Tailnet off by default, both parties see §6.2 DERP disclosure before use, no direct guarantee or IP preference. |
| II Trust | Both OIDC identities → explicit sender approval → both SAS confirmations before data channel opens | U1 fails closed on mismatch or refresh without fresh SAS. The third distinct failed comparison locks the share. |
| III Integrity | All versions require receiver whole-file SHA-256, mismatch terminal | No file path here. F1–F2 check feasibility now. S7 verifies integrity and frame limits. S10–11 add WebCrypto E2EE, authenticated headers and nonce tests. |
| IV Storage | No server file content or decryption material | ADR 02 and redaction contract limit evidence and audit. No upload route. |
| V Resume | Client-only metadata, durable ranges only | ADR 05 covers quota and degraded modes. S8–9 prove recovery. |
| Workflow | Strict 001–005 order | Only the four 007 items below move forward. Security considerations and owner sign-off remain pending. |

The maintainer approved Constitution 1.2.0 on 2026-12-22, resolving C01 and C02 at policy level. F4 verification remains open. The plan grants no exception or phase acceptance. F1 and F2 must report incompatible assumptions before handover.

## Project Structure

### Documentation (this feature)

Planning stays in specs/001-plan-foundation/. During execution maintain canonical requirements and roadmap in Devdocs, place review evidence in Devdocs/Sprint01/ and ADRs in Devdocs/adr/. Keep the approved constitution under .specify/memory/.

### Source Code (repository root)

Proposed frontend/ and backend/ each own tests and lockfiles. A single local CI script on the Mac Studio runs separate checks then packages disposable build artifacts. It is not a GitHub workflow. Keep experiments in experiments/ outside deployable trees. No production signaling endpoints, transfer code, final UI or public deployment.

## Delivery sequence and capacity

This is a single-owner scheduling proposal, conditional on available focused hours and lab access. The owner covers delivery, product, security, engineering, identity and package-check responsibilities sequentially. The [P] task markers describe separable work, not concurrent staff. Reforecast at the end of each work week and move the gate when capacity or evidence is short. Reserve time for repeats and corrections.

| Owner responsibility area | Work allocation in hours | Reserve | Total |
|---|---|---:|---:|
| Backend and identity | H1 and profile 12, F4 and state 8, shell and CI 12, ADRs 12, backlog and review 8 | 12 | 64 |
| Frontend | B1 8, F1–3 18, shell 10, ADRs 10, replay and review 6 | 12 | 64 |
| Product | Clause inventory 16, U1 6, release and review 10 | 8 | 40 |
| Security | Protocol and U1 8, F4 and threats 12, privacy and review 12 | 8 | 40 |
| Delivery | Baseline and staffing 4, roadmap and backlog 12, freeze and review 8 | 8 | 32 |

Total 240 hours (30 person-days), including 48 hours reserve, across the responsibility areas above. For one owner this is approximately six focused working weeks, before calendar delays. The budgets are estimates to validate against a timed sample of ten clauses, one browser cell and the host profile. Reserve unallocated hours for setup delays and repeats. The owner records the evidence and the challenge/check pass.

### Phase 5 local reproduction scope

US3's continuous-integration wording means the single-owner local CI script on the Mac Studio; it does not require a hosted CI service. To satisfy SC-004, T034 must replay the committed shell setup in a clean temporary checkout, start both frontend and Docker-hosted backend there, and record explicit HTTP 200 probes. The same local script must show a normal pass that creates a disposable validation bundle and a deliberately failing check in a separate disposable copy that exits nonzero and leaves no bundle. Keep production services, credentials and data out of both runs. The validation bundle and file-based promotion/rollback rehearsal remain local evidence, not a deployable release package or production rollback claim.

| Working days | Sequential work and checkpoint |
|---|---|
| 1–3 | Freeze baseline, pin the amendment record, confirm available hours and lab access, and complete the timed sample. Start the first-pass inventory. |
| 4–8 | Complete inventory and roadmap, protocol and fixtures, profile host, record technical pins and scaffold clean shells. |
| 9–14 | Run H1, B1 and U1 as separately recorded studies; complete the second-pass trace and local CI. |
| 15–21 | Run F1–F4 as prerequisites permit; draft decisions and complete security/privacy analysis. |
| 22–26 | Complete feasibility checks, ADRs, risk ranking, clean replay and trace reconciliation. |
| 27–29 | Check Phase 002 rows, challenge missing/conflicting evidence, freeze a candidate and correct gaps. |
| 30 | Record the owner READY or HOLD decision; renew the freeze after any correction. |

Critical paths are host → H1 → ADR 01/07 → Phase 002 estimates and capability lab → B1/F1–3 → ADR 04/05/09/10. Both join the trace, threat and environment evidence at T037. The detailed task numbering supersedes the original 28-task draft. The decision rules live in [the contract](contracts/evidence.md).

## Reference architecture

Browsers authenticate through the issuer. Laravel authorises each control request, owns share lifecycle and delivers one event contract through two carriers. An approved pair establishes DTLS, compares fingerprints and confirms SAS before data-channel opening. Files and per-file verification remain between browsers. The approved receiver attests manifest completion to Laravel. Failures stop at the affected boundary. ADR 06 must illustrate creation, rejection, refresh and closure.

For S2–3 inject a test-only principal with issuer, subject, session expiry and authorised share membership. Reject missing, expired and cross-share principals. Disable fixture binding outside isolated tests and fail startup on production fixture configuration. S4 replaces it with verified OIDC identity and reruns the same denial cases before any production use.

## Release and handover

- S2–3 transport and abuse controls precede S4–5 identity, approval and lifecycle. S6–7 connection and transfer precede S8–9 durable recovery. Carry state, frame, integration and browser tests at each applicable phase.
- After S9 require DTLS, verified whole-file hash, SAS, tier-specific resume and the four early 007 items (ICE failure UX, no-TURN disclosure, browser gating and Tailnet UI). Validate VER-V1-001–007 including exclusions. No dependency on v1.5 encryption.
- VG-5 requires applicable project checks, the owner security check, published limitations and end-to-end production-tier trust, recovery and failure evidence. Assign work and capacity for VG-1–4 before the S9 gate. The gate itself adds no sprint.
- S10–11 add application encryption. S12 finishes diagnostics and UX. S13 packages the add-on and checks VER-V15-001–004 plus v1 regression. Tailnet Direct remains excluded from both. Native mobile clients remain deferred.
- For each phase the owner records mapped acceptance tests, failure paths, documentation and evidence checks. Strict typing, justified exceptions for any use of `any`, one source of protocol constants, redacted logging and explicit owner security checks apply throughout.

## Complexity Tracking

Two shells follow the mandated split. Use existing document formats for governance. No extra orchestration service, hosted test dependency for CI or constitutional deviation proposed.
