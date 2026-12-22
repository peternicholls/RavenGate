# Tasks — Sprint 1 foundation and architecture

Delivery paths are repository-relative. Planning references are feature-relative. Unchecked boxes represent future work; `[X]` marks completed tasks. [P] identifies work that can be separated by file after prerequisites; one owner performs it in dependency order. See [plan](plan.md) for day allocations and [research](research.md) for trial criteria.

## Phase 1 — Setup

- [X] T001 Delivery records the actual candidate revision and working-file digests, PRD sections 1–14, appendices A–D and eight phase pins in Devdocs/Sprint01/baseline.md. Reference the 2026-12-22 owner adoption of Constitution 1.2.0 for C01/C02 separately from F4 security verification (FR-001, FR-002).
- [X] T002 [P] Delivery lead records the single owner, sequential role responsibilities, available capacity and timed samples in Devdocs/Sprint01/capacity.md (FR-008).
- [X] T003 [P] Engineering records host access, worker budget, test devices, issuer options, supported runtime pins and missing resources in Devdocs/Sprint01/setup.md (FR-004, FR-007).

## Phase 2 — Foundations

- [X] T004 After baseline capture in T001, the owner records synthetic fixtures, redaction checks, evidence fields and thresholds, privacy limits and hold rules across engineering and security responsibilities in Devdocs/Sprint01/protocol.md using contracts/evidence.md (FR-004, FR-005, FR-008).

## Phase 3 — US1 · P1 · Reconciled scope · S1-D1 and D2

Owner check SC-001 — trace both ways and deliberately remove a Tailnet assignment in a copy.

- [X] T005 [P] [US1] The owner builds Devdocs/Sprint01/obligations.csv, then makes a separate trace pass in Devdocs/Sprint01/trace.csv with all current requirement IDs per data-model.md. Preserve differences before reconciliation (FR-001).
- [X] T006 [P] [US1] Delivery maps all phase dependencies, test obligations and accountable exit checks in Devdocs/Sprint01/roadmap.md. Budget VG-1–4 and assign VG-5. Classify each CHK001–064 in Devdocs/Sprint01/applicability.csv per the contract (FR-002).
- [X] T007 [US1] Product reconciles VER-V1 and VER-V15 with browser-specific recovery, deferred scope and release gates in Devdocs/Sprint01/boundaries.md after T005–T006 (FR-002).
- [X] T008 [US1] Verify S1-D1/D2 against the adopted revision. Run validate.py and negative fixtures, conduct the owner clause-meaning pass and record resolved differences or blockers in Devdocs/Sprint01/evidence/trace.md (FR-001, FR-002).

## Phase 4 — US2 · P1 · Feasibility and safety · S1-D3, D4 and D6

Owner checks SC-002–003 — replay seven studies, inspect twelve decisions and test every risk trigger against a hypothetical breach.

- [X] T009 [P] [US2] Backend runs H1 in experiments/hosting/ and records sustained load, replacement, forced fallback, reconnect and constrained outcomes in Devdocs/Sprint01/evidence/H1.md (FR-004).
- [X] T010 [P] [US2] Owner runs three ICE-only Chrome–Safari same-host attempts under the approved two-browser, same-network scope and records the narrowed result and remaining matrix gaps in Devdocs/Sprint01/evidence/B1.md (FR-004).
- [X] T011 [P] [US2] Owner conducts the approved owner-only formative walkthrough and records its limited findings and the deferred participant threshold in Devdocs/Sprint01/evidence/U1.md (FR-004).
- [X] T012 [US2] Owner completes F1 with bounded-memory streaming SHA-256 measurements, known-answer and Node/OpenSSL checks, worker responsiveness and cancellation findings in Devdocs/Sprint01/evidence/F1.md (FR-004).
- [ ] T013 [US2] Frontend executes F2 on production pairs and records compatible limits in Devdocs/Sprint01/evidence/F2.md (FR-004).
- [ ] T014 [US2] Frontend executes F3 interruption and recovery matrix in Devdocs/Sprint01/evidence/F3.md (FR-004).
- [X] T015 [US2] Backend and security exercise F4 against Constitution 1.2.0 in Devdocs/Sprint01/evidence/F4.md (FR-004, FR-005).
- [X] T016 [US2] Backend records H1 disposition, worker ceiling, fallback parity and replay cursor policy in Devdocs/adr/001-transport.md after T009 (FR-003).
- [X] T017 [US2] Backend records authoritative state, transactions, expiry, idempotency, retention and F4 race outcomes in Devdocs/adr/002-state.md (FR-003).
- [ ] T018 [P] [US2] Identity lead scores two issuer options and records selection or time-limited trial in Devdocs/adr/003-identity.md (FR-003).
- [X] T019 [US2] Owner records F1 measurements, memory projection, cancellation, scheduling and streaming-hash compatibility decision in Devdocs/adr/004-worker.md (FR-003).
- [X] T020 [US2] Owner records the F3 metadata observation, recovery keys, migration and safe discard proposal in Devdocs/adr/005-recovery.md; durable output validation remains open (FR-003).
- [X] T021 [US2] Engineering diagrams authority, trust and failure sequences with the test principal contract in Devdocs/adr/006-boundaries.md (FR-003).
- [X] T022 [US2] Backend records supported host and rejected profiles, database migration capability and fallback cost after H1 in Devdocs/adr/007-host.md (FR-003).
- [X] T023 [US2] Security and backend resolve F4 lifecycle scenarios in Devdocs/adr/008-lifecycle.md with a link to the adoption decision (FR-003, FR-005).
- [X] T024 [US2] Owner records the stage-scoped release matrix and B1/F3 evidence with untested cells explicit in Devdocs/adr/009-capabilities.md (FR-003).
- [X] T025 [US2] Owner records the stage-scoped 64 KiB observation, F2 hold and S7 two-direction/browser-pair verification scope in Devdocs/adr/010-framing.md; no production frame-size change is accepted (FR-003).
- [X] T026 [US2] Owner records the approved deferral of production retention/deletion values in Devdocs/adr/011-privacy.md; no production identity/audit/journal collection until reopened before Phase 003 (FR-003, FR-005).
- [X] T027 [US2] Engineering compares environment profiles and package recovery strategy in Devdocs/adr/012-delivery.md (FR-003, FR-007).
- [X] T028 [US2] Security enumerates all assets, actors, entry points and crossings per data-model.md in Devdocs/Sprint01/threats.md. Check C01/C02 against F4 and document residual receiver trust (FR-005).
- [X] T029 [US2] Security links interception to SAS mismatch, token misuse to expiry, replay to duplicate IDs, impersonation to wrong subject and abuse to quota denial in Devdocs/Sprint01/controls.csv. Include authorisation, audit redaction, key isolation, residual risk and negative test owners after T028 (FR-005).
- [X] T030 [US2] Owner scores all candidates in Devdocs/Sprint01/risks.csv after the studies, decisions and control review. Retain the full ranked list and identify ten highest with triggers, owners, deadlines, mitigation and contingency. Run and record an owner challenge pass, carrying explicit held/partial evidence into gate-specific blockers (FR-006).

## Phase 5 — US3 · P2 · Reproducible environment · S1-D5

Owner check SC-004 — the owner follows [quickstart](quickstart.md) and reproduces both starts, green checks and blocked packaging on failure.

- [X] T031 [P] [US3] Frontend defines a landing smoke test in frontend/tests/ and scaffolds strict SvelteKit with Vitest, package scripts and frontend/package-lock.json (FR-007).
- [X] T032 [P] [US3] Backend defines a health test in backend/tests/Feature/ and scaffolds Laravel with PHPUnit, disposable settings and backend/composer.lock (FR-007).
- [X] T033 [US3] After T031–T032 build a local CI script on the Mac Studio (no GitHub Actions or hosted CI; path recorded in Devdocs/Sprint01/setup.md) with separate locked checks, gated artifact packaging, redaction checks and no deployment credentials (FR-007).
- [X] T034 [US3] Owner replays the setup in a clean temporary checkout, starts the frontend and Docker-hosted backend there, records explicit HTTP 200 probes, repeats locked local CI builds and artifact digests, rejects a corrupt bundle, rehearses disposable promotion and rollback, audits routes and records passing plus deliberately failing-check/no-package outcomes in Devdocs/Sprint01/evidence/CI.md. No hosted CI, deployment, production credentials or production data (FR-007, SC-004).

## Phase 6 — US4 · P2 · Phase decision

Owner check SC-005 — a sample valid pack passes, stale or missing owner decision fails.

- [X] T035 [P] [US4] Delivery prepares ten S2-D1–5 and S3-D1–5 rows in Devdocs/Sprint01/phase002.csv with estimates, dependencies and observable tests including payload boundaries, replay and abuse limits. Assign every G10 subsidiary obligation to one or more rows and verify the S4 identity transition (FR-008).
- [X] T036 [P] [US4] Security rehearses each G1–12 failure and clean, stale, rejected and missing-responsibility cases in Devdocs/Sprint01/evidence/gate.md using synthetic reviews (FR-008).
- [X] T037 [US4] After US1–3 and T035–T036, the owner reconciles capacity, dependency order and open blockers against Devdocs/Sprint01/capacity.md and Devdocs/Sprint01/phase002.csv (FR-008).

## Phase 7 — Polish and close

- [X] T038 After T037 audit links, redaction, all SC-001–005 evidence or gaps and all six deliverables. Audit all carry-forwards and freeze exact bytes per contracts/evidence.md in Devdocs/Sprint01/manifest.md (FR-001, FR-005, FR-008).
- [X] T039 The owner records engineering, product and security decisions plus capacity agreement against T038 in Devdocs/Sprint01/reviews.md. Record READY or HOLD with reasons, owners and next review. Repeat T038 and reviews after corrections (FR-008). The 2026-12-22 decision approved local Phase 002 development; a refreshed freeze and owner decision are required for this corrected package.

## Dependencies and execution order

T001 baseline capture → T005 and T006 in sequence → T007 → T008. Keep F4 security verification distinct from policy adoption. T002 and T003 run as separate task inputs. T004 needs the baseline only. Each study T009–T015 needs T004 and its own resources from T003. A missing host blocks H1 alone. T016–T027 may be drafted early and must cite the relevant study before acceptance. T028 can start during discovery. Finish T029 after T028 and T030 after T009–T029 and the environment review.

T031 and T032 can start after local runtime pins and T004 → T033 → T034. Prepare T035 and T036 as separate tasks after T004. T037 needs T002, T008, T030, T034–T036 or explicit evidence of their gaps → T038 → T039. Missing evidence required for local exit forces HOLD. Apply the [owner amendment](contracts/evidence.md) to T013 (S7), T014 (Phase 005), T018 (Phase 003) and other documented later gates. Keep deferred tasks unchecked until executed.

## Sequencing and implementation strategy

The [P] markers identify work that is separable by file, not concurrent staffing. One owner performs each item in dependency order. Demonstrate each story with its recorded evidence and stop at the owner decision.
