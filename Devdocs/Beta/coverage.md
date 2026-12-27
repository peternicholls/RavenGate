# Beta coverage and remaining release work

This map compares the [PRD](../PRD.md), [requirements](../REQUIREMENTS.md) and [sprint plan](../SPRINT-PLAN.md) with the current local implementation. The [Phase 003 evidence](../../specs/003-beta-launch/evidence/browser.md), [Phase 004 evidence](../../specs/004-direct-transfer/evidence.md) and [Phase 005 evidence](../../specs/005-durable-recovery/evidence.md) describe the scope of the recorded tests. The [release review](release-review.md) and [recovery review](recovery-review.md) pin the inputs reviewed at their respective dates. Subsequent changes require fresh verification.

## How to read this map

- **Local** means implementation and local checks cover the requirement in the stated scope. It does not establish production or owner acceptance.
- **Partial** means code or a local test covers part of the requirement, with a material qualification below.
- **Planned** means the requirement has a plan and tasks for a later milestone.
- **Boundary** identifies a deliberate version exclusion or policy constraint. Check the applicable release gate.
- **Baseline** refers to Phase 002 signaling evidence. Its prior local acceptance does not establish target-host capacity.

The tables group adjacent IDs with the same evidence. IDs refer to the authoritative requirement text. Approval is separate. See the [browser matrix](browser-matrix.md) for test scope and the [service trials](service-checks.md) for the current signaling checks.

## Release boundaries

| Gate | Evidence and remaining work |
|---|---|
| Private local beta | Signed-in, allowlisted participants can approve a recipient, compare codes, transfer and verify files, and resume where browser storage permits. [Workspace](../../frontend/src/routes/app/+page.svelte), [identity tests](../../frontend/beta/identity.spec.ts), [transfer tests](../../frontend/beta/transfer.spec.ts), [recovery tests](../../frontend/beta/recovery.spec.ts). Live managed identity and public hosting remain unverified. |
| v1 gate after Phase 005 | The v1 protocol uses WebRTC DTLS and whole-file SHA-256. The v1-critical Phase 007 subset is present in the beta UI. [Sprint gate](../SPRINT-PLAN.md#v10-release-gate-between-sprint-9-and-sprint-10) and [constitution](../../.specify/memory/constitution.md) require qualification, security review and owner acceptance. Local results do not pass this release gate. |
| v1.5 after Phases 006–008 | [Encryption plan](../../specs/006-application-encryption/plan.md), [media experience plan](../../specs/007-media-experience/plan.md), [add-on plan](../../specs/008-addon-handover/plan.md). Application-layer AES-GCM and the distributable SvelteKit package are future work. No companion agent or RavenGate relay is planned for these versions. |

## Coverage by requirement

| Requirement IDs | Local coverage | Evidence |
|---|---|---|
| FR-SHARE-001..008 | Local | [S](#evidence-s) |
| FR-AUTH-001..004 | Local | [I](#evidence-i) |
| FR-APPROVE-001..004 | Local | [S](#evidence-s) |
| FR-SAS-001..006 | Local | [S](#evidence-s) |
| FR-TRANSFER-001..002 | Local | [T](#evidence-t) |
| FR-TRANSFER-003 | Local | [T](#evidence-t) |
| FR-TRANSFER-004..010 | Local | [T](#evidence-t) |
| FR-SIG-001..013 | Baseline | [G](#evidence-g) |
| FR-RESUME-001..006 | Local | [R](#evidence-r) |
| FR-RESUME-007 | Local | [R](#evidence-r) |
| FR-RESUME-008..009 | Local | [R](#evidence-r) |
| FR-RESUME-010..012 | Partial | [R](#evidence-r) |
| FR-RESUME-013..016 | Local | [R](#evidence-r) |
| FR-E2EE-001..013 | Planned | [E](#evidence-e) |
| FR-UX-001..006 | Local | [U](#evidence-u) |
| FR-UX-007 | Local | [U](#evidence-u) |
| FR-UX-008..009 | Local | [U](#evidence-u) |
| FR-UX-010 | Local | [U](#evidence-u) |
| FR-UX-011 | Local | [U](#evidence-u) |
| FR-ADDON-001..004 | Planned | [A](#evidence-a) |
| FR-TAILNET-001..004 | Local | [U](#evidence-u) |
| FR-TAILNET-005 | Local | [T](#evidence-t) |
| FR-TAILNET-006 | Boundary | [A](#evidence-a) |
| NFR-PERF-001..002 | Partial | [T](#evidence-t) |
| NFR-PERF-003..004 | Local | [T](#evidence-t) |
| NFR-REL-001 | Partial | [R](#evidence-r) |
| NFR-REL-002 | Local | [R](#evidence-r) |
| NFR-REL-003 | Partial | [R](#evidence-r) |
| NFR-REL-004 | Local | [R](#evidence-r) |
| NFR-REL-005 | Partial | [R](#evidence-r) |
| NFR-SEC-001..002 | Boundary | [S](#evidence-s) |
| NFR-SEC-003 | Local | [G](#evidence-g) |
| NFR-SEC-004 | Boundary | [S](#evidence-s) |
| NFR-SEC-005 | Partial | [E](#evidence-e) |
| NFR-SEC-006 | Partial | [E](#evidence-e) |
| NFR-SEC-007 | Partial | [S](#evidence-s) |
| NFR-OPS-001..005 | Baseline | [O](#evidence-o) |
| PROT-FRAME-001..008 | Local | [T](#evidence-t) |
| PROT-TYPE-001..008 | Local | [T](#evidence-t) |
| PROT-TYPE-009..010 | Local | [R](#evidence-r) |
| PROT-TYPE-011..012 | Local | [T](#evidence-t) |
| PROT-SIG-001..011 | Baseline | [G](#evidence-g) |
| PROT-FLOW-001 | Local | [T](#evidence-t) |
| PROT-FLOW-002..005 | Local | [T](#evidence-t) |
| PROT-FLOW-006 | Partial | [R](#evidence-r) |
| PROT-BOUNDS-001..004 | Local | [T](#evidence-t) |
| PROT-BOUNDS-005..006 | Planned | [E](#evidence-e) |
| SM-SENDER-001..002 | Local | [S](#evidence-s) |
| SM-SENDER-003..004 | Partial | [R](#evidence-r) |
| SM-RECEIVER-001..003 | Local | [S](#evidence-s) |
| SM-RECEIVER-004 | Partial | [R](#evidence-r) |
| SM-RECONNECT-001 | Partial | [R](#evidence-r) |
| SM-RECONNECT-002..003 | Local | [R](#evidence-r) |
| PLAT-BROWSER-001..004 | Partial | [U](#evidence-u) |
| PLAT-BROWSER-005..007 | Local | [U](#evidence-u) |
| PLAT-ICE-001..005 | Local | [T](#evidence-t) |
| PLAT-DATA-001..002 | Local | [T](#evidence-t) |
| VER-V1-001 | Partial | [V](#evidence-v) |
| VER-V1-002 | Local | [T](#evidence-t) |
| VER-V1-003 | Local | [R](#evidence-r) |
| VER-V1-004 | Partial | [V](#evidence-v) |
| VER-V1-005 | Partial | [U](#evidence-u) |
| VER-V1-006 | Boundary | [E](#evidence-e) |
| VER-V1-007 | Boundary | [A](#evidence-a) |
| VER-V15-001..003 | Planned | [E](#evidence-e) |
| VER-V15-004 | Boundary | [A](#evidence-a) |

## Evidence G

[Phase 002 review](../Phase002/reviews.md), [HTTP contract](../../specs/002-signaling-control-plane/contracts/http-api.md), [message contract](../../specs/002-signaling-control-plane/contracts/messages.md), [signaling tests](../../backend/tests/Feature/Signaling/) and [browser client tests](../../frontend/tests/signaling/). The earlier Phase 002 record contains the original stream and polling, replay, rate, transport and overload evidence. The [current service trials](service-checks.md) repeat the transport and capacity exercises. Synthetic load clients exercise the protocol, while [the application tests](../../frontend/beta/) exercise actual account sessions. The [shared protocol](../../shared/signaling-protocol.json) and [parity test](../../backend/tests/Unit/Signaling/ProtocolParityTest.php) cover limits and message definitions. HTTPS is required for signaling.

## Evidence S

[Share lifecycle](../../backend/app/Signaling/ShareLifecycle.php), [share controller](../../backend/app/Http/Controllers/Beta/ShareController.php), [trust gate](../../backend/app/Signaling/TransferGate.php), [presence and failure handling](../../backend/app/Signaling/Presence.php), [session grants](../../backend/app/Signaling/SessionPrincipalVerifier.php), [SAS derivation](../../frontend/src/lib/connect/sas.ts), [browser controller](../../frontend/src/lib/connect/controller.ts), [share contract](../../specs/003-beta-launch/contracts/shares.md), [SAS lifecycle tests](../../backend/tests/Feature/Signaling/SasLifecycleTest.php), [race tests](../../backend/tests/Concurrency/Signaling/SasRaceTest.php) and [share access tests](../../backend/tests/Feature/Beta/ShareAccessTest.php). The receiver attests completion. The server cannot independently inspect file integrity. [Security review](identity-review.md) and [release review](release-review.md) record findings against specific snapshots. Check subsequent changes and fresh tests before relying on a review. No file bytes enter the control plane. The [checklist review](checklist-review.md) records one qualification for NFR-SEC-007. The existing operations schema retains allowlisted reason and method alongside event, time and share hash. The literal field list in CHK010 is narrower.

## Evidence I

[OIDC client](../../backend/app/Identity/OidcClient.php), [identity session](../../backend/app/Identity/IdentitySession.php), [read-only signaling session](../../backend/app/Http/Middleware/ReadOnlySignalSession.php), [identity tests](../../backend/tests/Feature/IdentityTest.php), [local identity browser tests](../../frontend/beta/identity.spec.ts) and [managed tenant configuration](../../deploy/identity-managed/README.md). Local verified-email registration, login and logout were tested. Apple and Google used synthetic broker simulations. The [mock plans](../../deploy/identity-managed/tests/README.md) check the intended configuration without provisioning a tenant. Live provider registration, mail delivery, real social sign-in and tenant policy remain unverified.

## Evidence T

[Frame codec](../../frontend/src/lib/transfer/wire.ts), [manifest checks](../../frontend/src/lib/transfer/manifest.ts), [transport](../../frontend/src/lib/transfer/transport.ts), [transfer controller](../../frontend/src/lib/transfer/controller.ts), [hash worker](../../frontend/src/lib/transfer/hash.worker.ts), [transfer unit tests](../../frontend/tests/transfer/), [authenticated transfer tests](../../frontend/beta/transfer.spec.ts), [Phase 004 evidence](../../specs/004-direct-transfer/evidence.md) and [SCTP probe](../../experiments/feasibility/f2-transfer-size/README.md). Logical frames retain the PRD format and use bounded SCTP pieces. The default window starts at 32 and grows back to that cap after NACKs. The [configurable window](../../frontend/src/lib/transfer/window.ts) accepts 4–256 chunks. A rate cap paces chunks and can lower the effective window. A separate 16 MiB budget bounds unacknowledged bytes. See [window tests](../../frontend/tests/transfer/window.spec.ts). A same-host 1 GiB synthetic fixture passed in 71.98 seconds, including independent digest comparison. See [the result](../../experiments/feasibility/transfer-browser/large-results-2026-12-26.json). The worker and checkpoint design bound buffers. Signed-in 2,049 MiB and 4,097 MiB trials, including their independent digest checks and the separate 100 GiB hashing run, are detailed in [Phase 004 evidence](../../specs/004-direct-transfer/evidence.md). A 100 GiB live transfer and physical-network throughput remain unverified. The [two-container tests](lan-trial-evidence.md) exercised ordinary host-only paths and a private STUN fixture with both Chromium and Firefox. STUN-only configuration rejects relay candidates. Browser route statistics cannot reveal every underlying network hop.

## Evidence R

[Recovery controller](../../frontend/src/lib/transfer/controller.ts), [local storage](../../frontend/src/lib/transfer/storage.ts), [metadata repository](../../frontend/src/lib/transfer/checkpoint.ts), [resume protocol](../../frontend/src/lib/transfer/resume.ts), [checkpoint sizing](../../specs/005-durable-recovery/checkpoint-sizing.md), [recovery contract](../../specs/005-durable-recovery/contracts/recovery.md), [storage tests](../../frontend/beta/storage.spec.ts) and [signed-in refresh tests](../../frontend/beta/recovery.spec.ts). Local tests cover sender and receiver reload, concurrent writers, revoked permissions, changed files, missing IndexedDB, fresh SAS and checksum matching. The memory fallback offers a single ZIP with validated relative names and optional individual downloads. The [1,000-file trial](evidence/project-1000.json) compared every archive member independently. [ZIP export](../../frontend/src/lib/transfer/output.ts) and the [signed-in transfer test](../../frontend/beta/transfer.spec.ts) cover the local workflow. The browser creates the ZIP in memory, so larger batches need a writable folder. Check native download behaviour on the target browsers. A new peer connection is negotiated for recovery. The implementation does not call the browser's ICE restart API. The owner should reconcile that implementation choice with FR-RESUME-010 and SM-RECONNECT-001. Connection establishment is time bounded. Human comparison and source rehash are separate. A [Linux Chromium trial](native-folder-evidence.md) exercised actual native folder permission and recovery. The [page suspension checks](../../frontend/beta/lifecycle.spec.ts) paused JavaScript on the sender and receiver separately. Other platforms, physical power loss, full device suspension and eviction need device testing. A temporary working file and incomplete-folder marker can remain on failure. The [review](recovery-review.md) records residual filesystem and privacy limits.

## Evidence U

[Public network test](../../frontend/src/routes/test-network/+page.svelte), [Tailnet disclosure](../../frontend/src/lib/workspace/Tailnet.svelte), [browser capability checks](../../frontend/src/lib/workspace/display.ts), [transfer controls](../../frontend/src/lib/workspace/TransferPanel.svelte), [privacy guide](../../frontend/src/routes/privacy/+page.svelte), [help](../../frontend/src/routes/help/+page.svelte), [technical guide](../../frontend/src/routes/technical/+page.svelte) and [site tests](../../frontend/beta/site.spec.ts). Tailnet is opt-in on both sides and does not change ICE policy. The user's Tailscale may use DERP, which the browser cannot detect. Public preflight reports discovery, not guaranteed reachability. The [popover tests](../../frontend/beta/tailnet.spec.ts) cover keyboard focus, dismissal and the user guide. The [network tests](../../frontend/beta/network.spec.ts) exercise blocked routes, help and recovery. The [Phase 007 review](../../specs/007-media-experience/tasks.md) still covers the broader release. The [upload slider](../../frontend/src/lib/workspace/TransferPanel.svelte) selects discrete bandwidth presets. The [workspace](../../frontend/src/routes/app/+page.svelte) shows the specified direct-connection failure message and network test, retry and help actions. The [signed-in transfer test](../../frontend/beta/transfer.spec.ts) exercises the slider. The Phase 007 release review still needs the complete browser, keyboard, screen-reader and accessibility evidence. The [power and pacing tests](../../frontend/beta/power.spec.ts) cover simulated charging changes, unavailability and slider changes. [Rate tests](../../frontend/tests/transfer/rate.spec.ts) check the rolling 30-second interval, pauses and stalls. [Log tests](../../frontend/tests/transfer/log.spec.ts) check bounded acknowledgement grouping. Physical battery tests remain open. Full browser support and suspension need the target matrix.

## Evidence O

[Signaling runbook](../runbooks/signaling.md), [beta runbook](../runbooks/beta-runtime.md), [prune command](../../backend/app/Console/Commands/BetaPrune.php), [installer checks](../../scripts/beta-host-check.sh), [package guide](packaging.md) and [local host installation smoke](../../scripts/test-host-install.py). The hosted installer checks provider setup, encryption keys, schema, health and migration status. [The archive trial](../../scripts/test-host-web.py) tests the extracted package with the external services simulated on loopback. The local proxy, PHP-FPM and MariaDB tests cover a simulated host. Actual hosting worker limits, network behavior, monitoring, log rotation, backup expiry and real delivery require host qualification. The scheduled cleanup must be installed and monitored on that host. No public deployment was tested.

## Evidence E

[Phase 006 specification](../../specs/006-application-encryption/spec.md), [crypto contract](../../specs/006-application-encryption/contracts/crypto.md) and [tasks](../../specs/006-application-encryption/tasks.md). The current beta uses DTLS and SHA-256. The v1.5 work adds WebCrypto ECDH, HKDF, AES-GCM, AAD and session salt. Before implementation, resolve exact key encoding, version negotiation, retransmission under a nonce and the finite 96-bit collision bound. No application-layer encryption is implemented or claimed here.

## Evidence A

[Phase 008 specification](../../specs/008-addon-handover/spec.md), [add-on contract](../../specs/008-addon-handover/contracts/addon.md), [release contract](../../specs/008-addon-handover/contracts/release.md) and [tasks](../../specs/008-addon-handover/tasks.md). The site contains a transfer UI and controllers. A separately packed SvelteKit library, exported stores/components, authenticated server adapters and a clean consumer test are still planned. The hosted beta archive is an application package. It does not establish add-on distribution. No companion agent or RavenGate relay is included.

## Evidence V

[Version gate](../SPRINT-PLAN.md#v10-release-gate-between-sprint-9-and-sprint-10), [PRD staging](../PRD.md#14-open-questions), [beta runbook](../runbooks/beta-runtime.md) and [review](release-review.md). v1 can omit the application-layer encryption scheduled for v1.5. The local beta is a testing candidate. A production gate requires the target host, identity and email services, physical networks, browser matrix, privacy decisions, security review and owner acceptance. Completion in the UI is an attested result. The server cannot inspect the file.

## Verification priorities

1. On the intended host, verify actual email delivery and Apple and Google sign-in, test uninvited and unverified accounts, and exercise logout during service loss. Confirm host logs and backup retention against [ADR 011](../adr/011-privacy.md).
2. Use separate physical devices and networks. Record browser versions, route outcome, loss and reconnect behavior, native folder permission prompts, interrupted writes, physical disk exhaustion and suspension. Test the two latest Chrome and Edge versions, latest two Firefox versions and current Safari. Safari and mobile remain best effort.
3. Recheck the complete gate after source changes. Run the [site and transfer tests](../../frontend/beta/), [local CI](../../scripts/ci-local.sh), [signaling acceptance](../../scripts/acceptance-local.sh) and [package rehearsal](../../scripts/rehearse-local-package.sh). Document failed and skipped cells with their actual conditions.
4. Review the Phase 007 media controls, accessibility and diagnostics. The memory fallback offers a single ZIP preserving relative paths. Verify its memory ceiling and download behaviour on target browsers. Confirm that any remaining differences from the PRD have an explicit disposition.
5. For v1.5, complete the Phase 006 crypto review and interoperation tests, Phase 007 full browser and accessibility evidence, then Phase 008 packaging and operational rehearsal. Record any deferred PRD §14 questions with the owner.

## Qualifications

The project restricts local browser tests to synthetic accounts. Native filesystem no-clobber and power-loss guarantees depend on browser and operating system behavior. The incomplete-folder marker helps users identify unverified outputs. Browser-origin storage quota does not report free space on the selected drive. [Checkpoint sizing](../../specs/005-durable-recovery/checkpoint-sizing.md) models bounded reopen counts and potentially larger retransmission of the open batch. These are modeled costs, not measured 100 GiB results.

The requirements table includes the Phase 002 baseline for context and all version gates. It does not authorize publishing, a hosted deployment, real-user processing or a later phase. The [privacy inventory](../adr/011-privacy.md) describes the remaining operator decisions.

## PRD section 14 decisions

| Question | Current disposition |
|---|---|
| Self-hosted DERP | Constitution 1.3.0 permits user-controlled Tailnet Mode with disclosure. RavenGate ships and configures no relay. Decide whether to document user-managed infrastructure at the release gate. |
| Companion agent | Deferred for v2. Scope and IPC require a separate decision. |
| Multi-party transfer | Deferred. Current approval and comparison cover one sender and one receiver. |
| iOS Safari limit | Unmeasured on physical iOS devices. Keep best-effort guidance until tested. |
| Ordered channel | The current reliable ordered channel matches the PRD. Revisit after representative lossy-network measurements. |
| ECDH key exchange | The [Phase 006 contract](../../specs/006-application-encryption/contracts/crypto.md) proposes post-SAS data-channel exchange. Frame allocation, precise encodings, version negotiation and nonce/retransmission risk need review before implementation. |

## Customer-visible distinctions

- An invitation requests access. The sender approves one verified recipient, and both people compare a short code before file details cross the connection.
- File verification and service closure are separate. The receiver checks each file. Both sides see completion only after the service confirms the receiver's report. A missing report leaves a retry path.
- Opening a recent share requires a fresh comparison. The sender may need to reselect the original files, and the recipient must grant access to the matching output. Unknown or changed files are never silently treated as complete.
- The application stores account and connection metadata. It does not receive file contents. Browser connection statistics show limited route information and cannot prove that an underlying Tailscale connection avoided DERP.
