# Scope trace validation — owner review

Task: T008 · Phase 3 US1  
Date: 2026-12-22  
Inputs: `Devdocs/REQUIREMENTS.md`, `Devdocs/Sprint01/obligations.csv`, `trace.csv`, `roadmap.md`, `applicability.csv`, the PRD and phase plan pins in `baseline.md`.

## Results

- Inventory contains 195 unique requirement IDs, including cross-cutting security and release-verification records. The obligation and trace CSVs each contain 195 rows, one per current requirement ID.
- Each mapped row has a PRD source locator, owner responsibility, phase, sprint, acceptance statement and release assignment. `applicability.csv` contains all 64 CHK001–CHK064 entries.
- The owner made two sequential passes and compared the resulting records. No row differences remain after reconciliation.
- At T008, the PRD, Constitution 1.2.0 and requirements register digests matched the S1-D1/D2 baseline pins. Later owner amendment 1.3.0 changed Constitution III and NFR-SEC-005; the affected requirement/trace row was refreshed, and the amendment inputs are re-pinned in `baseline.md`.
- `python3 specs/001-plan-foundation/validate.py` checks requirement references, duplicates, reverse coverage and record agreement. `python3 specs/001-plan-foundation/validate.py --self-test` exercises positive and negative validator fixtures.
- The roadmap retains S1–S13 ordering, the v1.0 gate after S9, the Phase 001 local handover decision, and Phase 007’s bounded v1 exception. `boundaries.md` carries the corresponding v1/v1.5 split.

## Owner check and limits

This is an owner check using two sequential passes. The validator verifies structure and references; it does not establish that a PRD clause was interpreted correctly or that every acceptance check is adequate. Clause meanings and source locators were checked against the current requirements register and governing PRD. Remaining concerns are recorded as phase-specific evidence gaps; this trace does not itself approve a phase.

## Negative fixture

A copy of `trace.csv` was made in memory and its `FR-TAILNET-004` assignment was removed. `validate()` rejected the copy with `unmapped requirement FR-TAILNET-004`. The working trace was not altered. This demonstrates reverse coverage for a deliberately removed Tailnet assignment.

## T038 schedule correction · 2026-12-22

The earlier two tables agreed with each other but repeated phase numbers in
the sprint field. Both now use [sprint plan](../../SPRINT-PLAN.md) delivery
windows. Slash-separated values cover multiple sprints. VG is the v1 gate
after Sprint 9. S12 rechecks its early items. S7 covers worker integrity
and per-file tracking before later UX work. Throttle, battery UI, ETA
and downloadable log are later UX scope. Exclusions are reviewed at release.
For the two §10 join controls, see PROT-SIG-002 and [S3-D3/D4](../phase002.csv).
The validator now rejects a shared out-of-phase value in both files.
The owner should review these revised assignments with the package.
