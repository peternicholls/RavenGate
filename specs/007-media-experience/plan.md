# Implementation plan — Media experience

[Specification](spec.md) · [UI contract](contracts/experience.md)

## Design

Extend the Phase 004 transfer controller and Phase 005 recovery state through a typed, read-only view model. Keep file names and file contents on the local device. Add Svelte controls and accessible progress views in `frontend/src/lib/workspace/` and shared diagnostic components in `frontend/src/lib/site/`. Reuse the existing public network test, browser guidance and Tailnet disclosure.

Throttle the sender at the transfer scheduler with the existing adaptive window and bounded inter-chunk delay. Sample acknowledged bytes for a monotonic rolling 30-second rate. Treat missing or zero throughput as an unknown ETA. Produce local downloadable JSON from an explicit allowlist of events, with no filenames, addresses, tokens, keys or payloads. Query the battery API only when present and allow manual resume.

## Verification

Exercise controlled sender/receiver flows at every preset, including rapid changes, pauses and connection loss. Check progress, ETA under zero rate and short sessions, log redaction and accurate terminal states. Test worker cancellation and UI responsiveness on synthetic large files. Record exact browser versions and capability outcomes; test keyboard navigation, screen reader names, reduced motion and narrow screens.

Recheck all v1 gate UX using the Phase 005 baseline. Coordinate any aggregate compatibility telemetry with the owner before enabling collection. Local diagnostics are the default. A host/network label must be user-provided and coarse, with no raw IP or identifying data.

## Release boundary

Phase 006 acceptance precedes this phase. Browser matrix evidence and accessibility walkthroughs must be recorded for the release gate. A real network pre-flight is needed before any claim about physical network success.

## Requirement trace

| Source | Tasks and acceptance |
|---|---|
| FR-UX-001..005; FR-TAILNET-001..005 | T007-01: check v1 diagnostics, both notices and unchanged ICE policy |
| FR-UX-006..007; NFR-PERF-003 | T007-03/04/08: pacing, window limits and capability-dependent pause |
| FR-UX-008; NFR-PERF-001 | T007-07: worker responsiveness and cancellation on synthetic large files |
| FR-UX-009..011; NFR-PERF-004 | T007-05/06/08: per-file progress, rolling ETA and local log |
| PLAT-BROWSER-001..007 | T007-01/09/10: tested versions, unsupported gating and advance warnings |
| NFR-SEC-001..002, 004, 006..007; NFR-REL-001..005 | T007-06/08/11: no content disclosure, recovery and terminal failures |
