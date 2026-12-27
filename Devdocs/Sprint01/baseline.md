# Sprint 01 baseline

Task: T001 · Phase 1 Setup · Feature `001-plan-foundation`

Written for: the single project owner who will check and freeze the Sprint 1 package.

## Candidate revision

- Git HEAD: `f8e1111daa54f1d40c55920987698e3392d40e7c` (branch `001-plan-foundation`, working tree clean when hashed).
- Tip commit subject: "feat: Update constitution to version 1.2.0 and reflect changes in related documents".

## Working-file digests (SHA-256)

Computed with `shasum -a 256` at the candidate revision.

| File | SHA-256 |
|---|---|
| Devdocs/PRD.md | a06d418b047d25b44388607c4d9e12e825c740194cd6c5681f76ec3ab956f4d5 |
| Devdocs/REQUIREMENTS.md | 1ca8ed76e680a67bee1cbf693097ddfa92841b5dfef760ebcac016233818b470 |
| Devdocs/SPRINT-PLAN.md | 7c0428aaee686d14688482e4df81a669cada36c84d7695d6133b91a9246b4ee8 |
| .specify/memory/constitution.md | 845b0ddb73b49f51c4c296c24c5365b1af1aa23fc7a724e3806e4f79e8917635 |
| specs/001-plan-foundation/spec.md | d3fe814898eb081d7d9b904dde844795d2e3fc95c2041b3cafd4ec67d802237c |
| specs/001-plan-foundation/plan.md | f6ea5762a0c29ed7464ad9f080f165b461feac7a9c05afd74d55edf3ac331bb8 |
| specs/001-plan-foundation/tasks.md | 2adb639730f8f3076a2962d9714c285429b71754e0b6bbf6321f19d44234baf0 |
| specs/001-plan-foundation/research.md | 4aca35abe25d5596634097e941ae18db65e14e2700e51edb46aee603c886046a |
| specs/001-plan-foundation/data-model.md | 8ae1728db4686927cbd6c37b011ac2c46fec74caa9eee377c84c7424af0ff8b6 |
| specs/001-plan-foundation/contracts/evidence.md | 5ed52b652da66b4659794ff138118c2c7afc7a91490c416931c46c9af5825297 |
| specs/001-plan-foundation/quickstart.md | dfa5566e82b22d1d8a142846ac32e5da7afd266cf40be05fb34bda3524dd0f70 |
| specs/001-plan-foundation/findings.md | e1af14f0e94110ddd30634177e7c76606931cd634f5052e9ef70d9f2515ec131 |
| specs/001-plan-foundation/checklists/requirements.md | d6ae187210be7983c1a7e1e6d6ab4f7ff0dc7a3983cd788e49d34884d2a05f95 |
| specs/001-plan-foundation/checklists/readiness.md | 6eb83a06473b71e3a855feba51770e771a888419b222cf0d77a3dd5ccec21d0a |
| Devdocs/checklists/requirements.md | ca7ad1bb034a690a6797df43583357951e5f8fd681868e1405e0876fcea77ea0 |

## Phase pins (Devdocs/SprintPhases)

| Phase | File | SHA-256 |
|---|---|---|
| 001 | 001-full-scope-research-and-program-definition.md | dc7aa930ef2931138941d9af8b4e1f7701935a35524b55971f4eda9c26d90b48 |
| 002 | 002-platform-foundations-and-signaling-control-plane.md | fcf232b45876808c33a27ff4f57e2306bd6c261be71bf989f86415873cd8396d |
| 003 | 003-identity-approval-gate-and-share-lifecycle.md | dc7505f200da2922db0659f9d7a5c0d63c3bb37a6ee1fd3e79e80d8704215fae |
| 004 | 004-direct-webrtc-data-plane-mvp.md | 12906dfaa57617a9910d7e1a1d81769012ad2f89b44d3075c65c941d942b7e9f |
| 005 | 005-resumability-storage-and-reliability-hardening.md | 1bacedb44288d256a55e67be96096d5e7ad98a82f65a9429d3037055abe64ee1 |
| 006 | 006-security-hardening-app-layer-e2ee-v1-5.md | 1b5a36ba137959db68e76deb1971ff2be131c0b3a5a70eceb2ae73ee4cd6c897 |
| 007 | 007-ux-diagnostics-and-browser-support-execution.md | aa2cbf514905a7e232418eeee99fdedab4d6823259ffbc603d3bf818415c9ec3 |
| 008 | 008-sveltekit-addon-release-readiness-and-operational-handover.md | 2b2a3d82089a44b9195a5017dd153192ac4650ca953cfa85b66447e74a69abd3 |

Phases 002–008 are specifications only and are not implementation-ready until Phase 001 exit criteria and its review gate are met (Devdocs/SprintPhases/README.md).

## PRD coverage (Devdocs/PRD.md)

- Sections 1–14 are present: 1 Product Overview, 2 Goals and Non-Goals, 3 Trust Model & Security Architecture, 4 Signaling Plane, 5 Data Plane, 6 Tailnet Mode, 7 Encryption, 8 Resumability & Storage, 9 Browser Support Policy, 10 Rate Limits & Abuse Controls, 11 UX & User Education, 12 Video-Specific UX Knobs, 13 SvelteKit Add-on, 14 Open Questions.
- Appendices A–D are present: A Canonical State Machines, B Protocol Envelope & Chunk Format, C Crypto Nonce Specification, D Browser Support Matrix.

## Constitution and approvals

- Constitution 1.2.0, ratified 2026-12-21, last amended 2026-12-22 (.specify/memory/constitution.md, amendment log entry 1.2.0).
- The project maintainer approved both amendments on 2026-12-22. This resolves the rules raised in C01 and C02 at policy level.
- This is a policy approval only. It is not a security review, and it does not accept Sprint 1 evidence or any phase. F4 verification remains open.

## Owner amendment re-pin — 2026-12-22 (C03 / Constitution 1.3.0)

The project owner directed that large transfers remain the goal. F1 established that native one-shot Web Crypto digest cannot meet the 1 GiB / 128 MiB target; the owner selected the narrowly scoped streaming SHA-256 path. Constitution 1.3.0 and NFR-SEC-005 now specify that exception. This delta preserves the original T001 pins above and records the inputs affected by the amendment.

Candidate Git HEAD: `778ccf1de46c2cac151df5e8bd745073a218ba36` (worktree changes remain uncommitted). Hashes below are exact current bytes, SHA-256; this table does not include this baseline file.

| File | Bytes | SHA-256 |
|---|---:|---|
| .specify/memory/constitution.md | 17870 | d113ae2403882a649cf5049878a61d6bc183f876199e2714b1bb4d2936d1c244 |
| Devdocs/PRD.md | 44380 | 219c87d6f005dfae9163bbf234568c31c4664c821ff7e63b6dd7d9b51f6bd10e |
| Devdocs/REQUIREMENTS.md | 30290 | e4983032b96cd10bc0116067f3d291e210b471d1c96fcc56d7b31b39531c610b |
| Devdocs/SPRINT-PLAN.md | 30414 | 94f9d4197c355ba5328026709b754795ee19d49cbb0b3ca58840f1d239b48b9c |
| Devdocs/Sprint01/boundaries.md | 3321 | 8c02b408238a2bb6f34283f2bd250a2c1539bf681b5fa6b98daafa92304911ff |
| Devdocs/Sprint01/evidence/F1.md | 3923 | dc29c19d97bd52497581fc1313542015ec50bfc5cac01db291afd6111e9c639b |
| Devdocs/Sprint01/evidence/phase4-inputs.md | 3635 | 94276be2ca19d37a6c3fd6a6de4e75acc544614858a9cc4abf31a7795418e279 |
| Devdocs/Sprint01/evidence/risks.md | 1674 | 36be817d50300c17c54253de9d25f77557eba541da8ad79e96c82f2f128982b6 |
| Devdocs/Sprint01/evidence/trace.md | 2262 | 9bf56bc089e257cb32cbcc374d85105400b07d773605b74c83018445b5da9c32 |
| Devdocs/Sprint01/obligations.csv | 32504 | 5d6262aa30f685c94a4c15ed5915733dd29b552a0b6c396303ca33c6e7f670d9 |
| Devdocs/Sprint01/risks.csv | 8865 | 3285563e0376335646357dc59e5cf80fac71c782539e0982ee5269ed843fec66 |
| Devdocs/Sprint01/trace.csv | 35108 | 2834f87c006c7a70ba209861a39e37cec86c57f46a82f3a14ff9088883993aee |
| Devdocs/adr/004-worker.md | 3488 | 41fb89dc07b55c8acd9b6b859864e13a6b3f909de10ebe3ece762cf81a0d0b1e |
| Devdocs/adr/010-framing.md | 1581 | ef14322ec4b1182a448f96e676b76522a769089d1a78b0b687f00a3eb89f0731 |
| Devdocs/checklists/requirements.md | 7702 | 1b5bc7a14476fcbbe174d24e0fc5ddbb024ea673332effa740ce42ae61579d95 |
| experiments/feasibility/streaming-hash/measure-cancel.mjs | 812 | 985b43b8570564bd12d1c9f6bbe75460e066c8c56496ae05365d08d7ccb05ec0 |
| specs/001-plan-foundation/contracts/evidence.md | 5092 | f82e35a2670a1c6e471e41b8753a87c86e55c826898082cf41df8285023ef6f4 |
| specs/001-plan-foundation/findings.md | 3636 | 06430598a9c91ab159184e36f344c7e94c09f7a8b00a3764af79c2546df68a74 |
| specs/001-plan-foundation/research.md | 10348 | 8e78c6f1266cefcd2749a5cefac4e61849cd5db7f7512bba9ec3fe2f9bfdae1c |
| specs/001-plan-foundation/tasks.md | 10399 | 5a7deb1f7f97f5854f46429e33c6274f5daff37b6b0ed7da829258996fe2e475 |

## Corrected handover candidate pin — 2026-12-22

The Sprint Plan status and deliverables were aligned with the prior local
handover decision for this corrected candidate. This supplements the historical
C03 amendment re-pin above; the manifest records the exact bytes of all inputs.
Owner decision on the corrected package is pending.

| File | SHA-256 |
|---|---|
| Devdocs/SPRINT-PLAN.md | 37b8071aad38adde2222d3c1d40e957a2ff2c9f51e3286a43d53a1b6f98094b9 |

## Sprint Plan status re-pin — 2026-12-26

The Sprint Plan now records the state of Sprints 2 and 3. This does not change
the Phase 001 package or its owner decision.

| File | SHA-256 |
|---|---|
| Devdocs/SPRINT-PLAN.md | 08a98e90188eb2245e408d7c06414f709bf598f403c7d83b2f8438fe5a013da1 |

## Private beta checkpoint · 26 December 2026

Current sprint-plan SHA-256 after recording the local implementation and separating the remaining release work. Historical manifests and owner decisions are unchanged.

| File | SHA-256 |
|---|---|
| Devdocs/SPRINT-PLAN.md | cdc5cd3b53cbb8fc6845a75c0c0ce8a37eb324751f90c46c0468428c447e2af4 |
