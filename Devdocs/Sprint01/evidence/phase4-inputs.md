# Phase 4 study inputs and owner decisions

Status snapshot: 2026-12-22 · Tasks T009–T030  
Owner model: one person; responsibility labels in tasks are not staffing assignments.

## Work completed without new inputs

- T009 local Docker H1 full 15-minute matrix plus constrained-pool recovery; `Devdocs/Sprint01/evidence/H1.md` is local-profile evidence only.
- T010 three Chrome–Safari same-host ICE-only attempts and T011 owner-only formative U1; full physical-network/participant thresholds remain unpassed.
- T012 bounded-memory streaming SHA-256 F1 prototype and T019 worker ADR. Owner selected the streaming path under Constitution 1.3.0.
- T015 F4 lifecycle tabletop and `Devdocs/Sprint01/evidence/F4.md`.
- T017 state transaction proposal, T021 trust/boundary map and test-principal contract, T023 lifecycle rules.
- T028 threat inventory, T029 control matrix and T030 full ranked risk register with owner challenge pass. Threat/control references resolve to 39 requirement links.
- T026 is closed as an owner deferral: production retention/deletion values remain unset, with no production identity/audit/journal collection until reopened before Phase 003.

## Current study constraints

| Task | Existing evidence | Needed to complete or accept |
|---|---|---|
| T009 H1 | Docker Desktop is available (24 CPUs, ~31 GiB); setup identifies this as a local stand-in. Owner has approved local Docker for this stage; shared-host suitability remains explicitly unproven. An isolated test service now exists and smoke checks pass. | Full H1 matrix will be measured against the local Docker profile; record that this is not a shared-host qualification. |
| T010 B1 | Owner scoped B1 to two browsers on the same network; Chrome–Safari connected 3/3 on one Mac. | Stage-scoped same-host cell complete. Physical LAN, consumer network, blocked-direct and other browser cells remain open. |
| T011 U1 | Protocol requires two unfamiliar participant pairs; no participants are recorded. | Owner-only walkthrough approved at this stage; evidence is formative and does not satisfy unfamiliar-participant threshold. |
| T012 F1 | Chromium 159 hashed a sparse 1 GiB file in 4 MiB slices with pinned `@noble/hashes` in 3.939 s; UI probe p95 0.77 ms. Node worker RSS increased about 3.5 MB. | T012/T019 complete for the stage. Constitution 1.3.0 allows the streaming SHA exception; v2.5.1 external audit is not established and constrained-device/browser matrix remains open. |
| T013 F2 | Chrome–Safari connected; 64 KiB acknowledged both ways; Chrome rejected 1 MiB and 4 MiB+68; reverse 1 MiB timed out before the browser UI host disappeared. | Owner holds final size selection pending full test; unrelated development continues. T025 records the hold. |
| T014 F3 | Chromium 159 exposes IndexedDB and File System Access API; synthetic metadata survived a reload. No output handle was opened. | Metadata probe only; durable output, interruptions, handle revocation and multi-tab recovery remain untested. |
| T018 issuer | Setup records the owner's prior deferral until identity work. | Carry forward the existing deferral; no new issuer choice assumed in Sprint 1. |

No task marked complete here represents product-runtime acceptance unless the evidence file says so. Remaining Phase 4 work is the full F2 two-direction/browser matrix and the F3 durable-output interruption matrix. Issuer comparison remains deferred to S4 under the owner’s existing decision. T030 records the F2 hold as a gate-specific risk; it does not stop unrelated development. B1/U1 stage-specific scopes remain distinct from their broader original matrices.
