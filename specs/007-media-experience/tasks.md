# Phase 007 tasks

The v1 beta already includes the controls marked complete below. These marks record local implementation and regression coverage. Phase 007 still follows Phase 006 for the full v1.5 qualification. See the [local evidence](../../Devdocs/Beta/README.md) and [coverage qualifications](../../Devdocs/Beta/coverage.md).

## Baseline

- [ ] T007-01 Recheck v1 network test, ICE failure actions, disclosure, Tailnet consent and browser warnings in `frontend/beta/` for FR-UX-001..005, FR-TAILNET-001..005 and PLAT-BROWSER-001..007.
- [x] T007-02 Define safe view state and log schema in `frontend/src/lib/workspace/` and [the UI contract](contracts/experience.md).

## Media controls

- [x] T007-03 Implement sender throttle presets, window and pacing integration in `frontend/src/lib/transfer/` for FR-UX-006 and NFR-PERF-003.
- [x] T007-04 Implement capability-detected battery pause in `frontend/src/lib/workspace/` for FR-UX-007.
- [x] T007-05 Add accessible per-file progress and 30-second rolling ETA in `frontend/src/lib/workspace/` for FR-UX-009..010 and NFR-PERF-004.
- [x] T007-06 Add bounded redacted JSON log download in `frontend/src/lib/workspace/` for FR-UX-011 and NFR-SEC-006..007.
- [ ] T007-07 Verify worker yielding, cancellation and responsive UI with synthetic large files in `frontend/tests/transfer/` for FR-UX-008 and NFR-PERF-001.

## Verification

- [x] T007-08 Test cap changes, pause/resume, empty files, recovery and failed verification in `frontend/beta/`.
- [ ] T007-09 Record browser versions, physical network cells and capability limits in `Devdocs/Phase007/evidence/` for PLAT-BROWSER-001..007.
- [ ] T007-10 Run keyboard, screen reader and reduced-motion walkthroughs and record gaps in `Devdocs/Phase007/reviews.md`.
- [ ] T007-11 Review privacy of diagnostic exports and any proposed telemetry in `Devdocs/Phase007/reviews.md`. Obtain owner decisions for collection or retention changes before enabling them.
