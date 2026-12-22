# Phase 4 study inputs and owner decisions

Status snapshot: 2026-12-22 · Tasks T009–T030  
Owner model: one person; responsibility labels in tasks are not staffing assignments.

## Work completed without new inputs

- T015 F4 lifecycle tabletop and `Devdocs/Sprint01/evidence/F4.md`.
- T017 state transaction proposal, T021 trust/boundary map and test-principal contract, T023 lifecycle rules.
- T028 threat inventory and T029 control matrix. Threat/control references resolve to 39 requirement links.
- T026 is closed as an owner deferral: production retention/deletion values remain unset, with no production identity/audit/journal collection until reopened before Phase 003.

## Current study constraints

| Task | Existing evidence | Needed to complete or accept |
|---|---|---|
| T009 H1 | Docker Desktop is available (24 CPUs, ~31 GiB); setup identifies this as a local stand-in. Owner has approved local Docker for this stage; shared-host suitability remains explicitly unproven. An isolated test service now exists and smoke checks pass. | Full H1 matrix will be measured against the local Docker profile; record that this is not a shared-host qualification. |
| T010 B1 | Owner scoped B1 to two browsers on the same network; Chrome–Safari connected 3/3 on one Mac. | Stage-scoped same-host cell complete. Physical LAN, consumer network, blocked-direct and other browser cells remain open. |
| T011 U1 | Protocol requires two unfamiliar participant pairs; no participants are recorded. | Owner-only walkthrough approved at this stage; evidence is formative and does not satisfy unfamiliar-participant threshold. |
| T012 F1 | Chromium 159 hashed a deterministic 64 MiB worker buffer in 98 ms; UI/cancel probes were responsive. Web Crypto digest is non-streaming; 1 GiB requires a 1 GiB input buffer. | 64 MiB measured. T012 requires owner policy choice among memory/scope change, reviewed streaming implementation, or explicit incompatibility before 1 GiB. |
| T013 F2 | Chrome–Safari connected; 64 KiB acknowledged; Chrome rejected 1 MiB and 4 MiB+68, reverse sequence incomplete after browser UI host disappeared. | Keep T013 open; rerun both directions with stable harness before choosing common frame size. |
| T014 F3 | Chromium 159 exposes IndexedDB and File System Access API; synthetic metadata survived a reload. No output handle was opened. | Metadata probe only; durable output, interruptions, handle revocation and multi-tab recovery remain untested. |
| T018 issuer | Setup records the owner's prior deferral until identity work. | Carry forward the existing deferral; no new issuer choice assumed in Sprint 1. |

No task marked complete here represents runtime implementation acceptance unless the evidence file says so. The owner decision for H1 and participant/network inputs are the main blockers to full Phase 4 acceptance.
