# Release boundaries — working reconciliation

Task: T007 · Sprint 1 US1  
Inputs: the current PRD, requirements register, Sprint Plan, phase specifications and Constitution 1.2.0.  
Status: **owner working reconciliation.** This document does not establish that Phase 001 has passed its evidence gate.

## v1 (Sprints 1–9 and v1.0 gate)

- Sprints 2–3 deliver signaling/control-plane foundations; Sprints 4–5 deliver verified identity, approval, share lifecycle and SAS; Sprints 6–7 deliver direct WebRTC transfer and whole-file integrity; Sprints 8–9 deliver tier-specific persistence and recovery.
- v1 does not require application-layer E2EE. WebRTC DTLS remains mandatory and the receiver verifies whole-file SHA-256.
- Cross-refresh recovery is required on the production-recommended Chrome/Edge tier where the PRD capability matrix permits it. Other tiers follow their stated limitations. A refresh destroys DTLS state, so approval may carry over but SAS must be freshly derived and confirmed before resumed bytes flow; recovery fails closed if a trust gate cannot be re-established.
- The v1.0 gate follows S9. It includes the bounded v1-critical subset of Phase 007: ICE failure UX/network test, no-TURN disclosure, browser gating and Tailnet UI/preflight/disclosure. Tailnet remains opt-in and off by default; the DERP disclosure is shown to both parties and the UI makes no direct-path guarantee.
- Companion agent/Tailnet Direct is excluded.

## v1.5 (Sprints 10–13)

- Sprints 10–11 add app-layer E2EE and authenticated chunk framing. S12 delivers remaining UX/browser work and verifies the items already accepted at the v1 gate. S13 packages the SvelteKit add-on and completes release/operations handover.
- v1.5 retains all v1 trust, integrity, privacy and recovery requirements. E2EE adds controls; it does not replace SAS, whole-file verification or direct-only RavenGate-operated infrastructure.
- Companion agent/Tailnet Direct remains excluded.

## Mandatory gates and open evidence work

1. Phase 001 is still in progress per `Devdocs/SprintPhases/README.md`. Its evidence, ADR, threat, risk, environment and owner checks across engineering, product and security responsibilities must pass before Phase 002 starts.
2. The maintainers’ Constitution 1.2.0/1.3.0 owner amendments resolve C01–C03 at policy level; they do not substitute for F4 security verification, F1 evidence or the Phase 001 owner gate.
3. T005 uses two sequential trace passes by the owner. Preserve and reconcile any differences in the owner trace.
4. All 64 entries in `Devdocs/checklists/requirements.md` remain unchecked. T006 applicability records when and where each implementation check is due; no checklist marker is evidence of a passed implementation check.
5. The reviewed roadmap assigns VG-1–4 and VG-5, but the available capacity record remains an estimate until the owner confirms dates and hours.

## Changes from prior baseline

No change is proposed to PRD product scope or the 001–008 phase sequence. This working reconciliation makes the v1/v1.5 gate placement explicit and carries forward the existing refresh/SAS and Tailnet disclosure constraints. Any clause-level disagreement found by the owner’s two-pass trace must be appended here with its disposition before T007 is accepted.
