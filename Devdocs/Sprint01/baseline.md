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
