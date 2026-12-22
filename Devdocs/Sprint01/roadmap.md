# Sprint 1 roadmap and gates

Task: T006 · Phase 3 — US1 scope reconciliation  
Authority: `Devdocs/SPRINT-PLAN.md`, `Devdocs/SprintPhases/001–008`, `Devdocs/REQUIREMENTS.md`, and Constitution 1.2.0.  
Status: mapped for review; this roadmap does not establish that Phase 001 is complete or authorize Phase 002 implementation.

## Dependency and owner acceptance map

| Phase / sprint | Scope and dependency | Test obligations to carry into backlog | Owner acceptance checks |
|---|---|---|---|
| 001 / S1 | Current foundation and owner evidence gate. Baseline → scope trace → studies/ADRs/threats → reproducible shells → owner decision. | T008 bidirectional trace and removed-assignment negative case; H1, B1, U1, F1–F4; CI positive/negative and clean replay; G1–12 missing/stale evidence failures. | Owner checks engineering, product and security considerations and records capacity. |
| 002 / S2–3 | Requires Phase 001 local exit and Docker migration capability. Qualify the target host at deployment preparation per [D1](capacity.md#owner-decisions). S2 transport foundation → S3 signaling security and controls. | SSE/long-poll contract parity; reconnect and stream replacement; 8 KiB envelope, 512-byte ICE, 20-candidate and total-cap boundaries; version/auth/replay denial; rate limits and redaction. | Owner checks backend protocol, abuse and privacy controls. |
| 003 / S4–5 | Requires Phase 002 control-plane contract. S4 verified OIDC identity → S5 sender approval, share lifecycle and SAS. | Unauthenticated, wrong-owner/role, expiry and rejection denials; approval gating; SAS mismatch, silence and fresh-confirmation cases; atomic three-failure lock/unlock/regeneration; whole-manifest completion and duplicate/stale reports. | Owner checks identity, backend, product and security requirements. |
| 004 / S6–7 | Requires Phase 003 approved and SAS-confirmed session state. S6 direct connection/manifest → S7 chunk protocol. | STUN-only direct path and failure; manifest validation; frame byte conformance, SCTP maximum-message spike, window/ACK/NACK/retransmit, multi-file and hash mismatch. | Owner checks frontend/backend integration and security trust/integrity paths. |
| 005 / S8–9 | Requires Phase 004 transfer protocol. S8 persistence → S9 reconnect and recovery. | Quota/storage denial and degradation; refresh before/after durable checkpoint; validated range reconciliation, original-offset retransmission, trust-gate re-establishment, bounded retries and safe restart. | Owner checks frontend recovery, backend state and security requirements. |
| v1.0 gate | After S9, before S10. Requires v1 scope evidence and its own release review; it is not a sprint. | Applicable checklist including CHK063–064; VG-1 network diagnostics/failure UX, VG-2 no-TURN disclosure, VG-3 browser gating, VG-4 Tailnet disclosure/preflight, VG-5 security and limitations. Exclude CHK019–025 only for this v1 gate. | Owner checks engineering, product, security and delivery criteria against the same frozen package. |
| 006 / S10–11 | Post-v1 v1.5 work; requires the stable S9 baseline. S10 key agreement → S11 chunk encryption. | ECDH/HKDF context, SAS-before-key exchange, nonce uniqueness, AAD binding, tamper/tag rejection, no key exposure. | Owner checks security and crypto requirements against the specified controls. |
| 007 / S12 | Remaining UX/browser work follows S11; only the explicitly identified v1-critical subset is pulled forward to the v1.0 gate. | Verify carried-forward network test, failure UX, disclosure and browser warnings; test remaining controls, worker hashing, per-file progress, ETA and logs. | Owner checks UX, browser behavior, policy copy and no-relay behavior. |
| 008 / S13 | Requires feature-complete v1.5 scope and prior phase evidence. | Package integration, SSE/long-poll parity, clean URLs, release checklist, runbooks, operational measures and unresolved-question disposition. | Owner checks engineering, product, security and delivery criteria, then records the operational handover decision. |

## Dependency decisions

- The plan’s 13-sprint sequence is preserved: S1 → S2 → S3 → S4 → S5 → S6 → S7 → S8 → S9 → v1.0 gate → S10 → S11 → S12 → S13.
- Phase 003’s existing plan combines identity, approval, SAS and share lifecycle. The sprint plan decomposes that work into S4 identity and S5 approval/SAS; both remain dependent on Phase 002 signaling.
- The four v1-critical Phase 007 items are scheduled at the v1.0 gate under Constitution 1.2.0’s scoped exception. No other Phase 007 work moves ahead of Phase 006.
- The owner accepted the Phase 001 local handover on 2026-12-22; Phase 002 local development may begin under the documented carry-forwards. Full Phase 001 acceptance for deployment and release, and all later phase gates, remain open. This roadmap records planned sequencing only.

## VG-1–VG-4 budget and VG-5 ownership

| Gate | Budget / assignment | Acceptance evidence |
|---|---|---|
| VG-1 | 8 hours proposed (Product 2, Frontend 6); allocate within S12 and confirm before gate scheduling. | Working `/test-network`, STUN/ICE diagnostics, actionable direct-failure guidance and retry/help actions. |
| VG-2 | 2 hours proposed (Product 1, Frontend 1); allocate within S12 and confirm before gate scheduling. | No-TURN disclosure on share creation. |
| VG-3 | 6 hours proposed (Frontend 4, Product 2); allocate within S12 and confirm before gate scheduling. | Chrome/Edge full, Firefox partial and Safari best-effort gating, with limitations shown before transfer. |
| VG-4 | 6 hours proposed (Product 2, Frontend 2, Security 2); allocate within S12 and confirm before gate scheduling. | Tailnet opt-in/off by default, bilateral DERP disclosure and no guaranteed-direct claim. |
| VG-5 | The owner checks the gate checklist across Engineering, Product and Security responsibilities; 8 hours proposed for package and decision work. Confirm capacity before booking. | Frozen v1 package, applicable checklist, security review, documented limitations and end-to-end production-tier trust/recovery/failure evidence. |

The VG-1–4 proposal totals 22 work-area hours (2.75 person-days at eight hours/day); VG-5 adds 8 package and decision hours (one person-day), before any additional security work discovered during the gate. These are planning estimates, not measured effort. `Devdocs/Sprint01/capacity.md` records the single-owner model and effort envelope. The owner confirms dates and available hours before gate booking. These allocations are not observed capacity or completed evidence.
