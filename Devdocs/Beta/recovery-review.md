# Phase 005 independent source review

Scope: browser connection, transfer, storage and workspace code against Constitution 1.3.0, PRD §§3, 4, 5 and 8 and the Phase 005 recovery contract. Read-only source review. No runtime checks or external actions were performed by this reviewer. The owner and implementation agents are editing the shared checkout, so these pins identify the files at report creation and require a new review after relevant changes.

## Findings

### High — Sender completion can precede share completion

At [controller.ts](../../frontend/src/lib/transfer/controller.ts#L825), the sender treats the final per-file verification as full completion and clears its checkpoint. At [controller.ts](../../frontend/src/lib/transfer/controller.ts#L811), the receiver attempts the separate server attestation and can fail it. The sender can therefore display completion while the share remains open and its code usable. The receiver is allowed to report completion only after verifying the entire manifest, but the absence of that report never implies completion under the Constitution and PRD §4.4.

Keep the sender in an explicit state indicating verified files while waiting for the service to confirm the attestation. On a service outage preserve the valid state and show that closure is unconfirmed. Handle a late accepted report idempotently. Cover the case where the receiver sends its last file verification and then cannot reach the service.

### High — Final names can appear before durable verification

[storage.ts](../../frontend/src/lib/transfer/storage.ts#L297) creates the final user-visible name before copying and rechecking its hash. If copying is interrupted, the browser exits, or verification fails, an empty or unverified file may remain under its intended final name. The discard path at [storage.ts](../../frontend/src/lib/transfer/storage.ts#L455) cleans partial entries only. Later recovery can remove some abandoned empty files, but the user may encounter the final name before recovery.

Write to an unmistakable staging name, verify its full contents and promote safely only after successful verification. Clean up only files demonstrably created by this transfer and unchanged since creation. File System Access has no universally available atomic exclusive-create or rename operation, so document the chosen fallback and test cancellation and crashes at each boundary. The existence check followed by getFileHandle(create=true) also leaves a race with external writers.

### Medium — Browser quota does not measure the selected folder

[TransferPanel.svelte](../../frontend/src/lib/workspace/TransferPanel.svelte#L55) reads the origin storage estimate and presents its available quota as free space at [TransferPanel.svelte](../../frontend/src/lib/workspace/TransferPanel.svelte#L165). A user-selected directory can be on a different volume; origin quota is not a reliable free-space measurement there. Keep the required 110% estimate but label it browser storage quota. Explain that the chosen drive needs separate space, and preserve validated progress on a write failure.

### Medium — Repeated checkpoint writes can be expensive for very large files

[storage.ts](../../frontend/src/lib/transfer/storage.ts#L204) opens a writable stream with keepExistingData and [storage.ts](../../frontend/src/lib/transfer/storage.ts#L256) closes it every bounded batch. Browsers can copy the entire existing file for each new stream. This can produce quadratic disk I/O on large files and require more free space than the user expects. Measure on the target browser and filesystem, disclose the tradeoff, and consider a checkpoint strategy with bounded copy cost while preserving close-before-metadata ordering.

## Strengths and limits

The transfer controller requires a current verified connection and binds recovery to the account, share and approved request. Resume validates saved ranges before advertising them and rehashes complete outputs. It does not store file bytes in IndexedDB. The UI requires explicit acceptance for new transfers and provides separate options for a previous folder or a fresh destination. The direct channel is restricted to STUN and rejects relay candidates. Browser connection statistics provide limited route information and cannot reveal an underlying Tailscale DERP path.

Native directory permissions, browser termination during a write, actual power loss and separate physical networks still need validation on the selected host and devices. Source inspection cannot establish those outcomes. Revisit the findings and pins after fixes.

## Review input hashes

| File | SHA-256 |
|---|---|
| `.specify/memory/constitution.md` | `d113ae2403882a649cf5049878a61d6bc183f876199e2714b1bb4d2936d1c244` |
| `Devdocs/PRD.md` | `219c87d6f005dfae9163bbf234568c31c4664c821ff7e63b6dd7d9b51f6bd10e` |
| `Devdocs/adr/005-recovery.md` | `6dfc77c54efe0b6d83652625219f1c7520f1e4100bd57ca599a4c509909ff0a0` |
| `frontend/beta/connection-harness.ts` | `6a8446fe6e6ac3901fa74ed1bc7091ace7cf5be1231053ab53c00520a615211c` |
| `frontend/beta/connection.spec.ts` | `a3f75c50ab5c01c9757489e5d238f7f963666346575d447b9024be51fe119463` |
| `frontend/beta/identity.spec.ts` | `8e916f60b2e0b52bc06e95f09db31029fff4d71bba1aa99ce3f7002cb9129abc` |
| `frontend/beta/recovery.spec.ts` | `309713fc12064fb6f382f2810ed8d11a1355a4ffb57dd69223d39847b6b11704` |
| `frontend/beta/site.spec.ts` | `01d024f763e9c810e7f588f7bce71ca38b497ffa0ec061e9f9ce8d88e1bd530c` |
| `frontend/beta/storage.spec.ts` | `e9701db3d699678484b0f47b4eb635d6280f2d44a6f0f96e9cbae13fd8ff4234` |
| `frontend/beta/transfer.spec.ts` | `0b2bfe88ff806943fc3172c500ace01cdf4502025386ce3cee8e81a3fe4899bf` |
| `frontend/beta/workspace.spec.ts` | `e6334d4d0ed541867a4f7764671a2b4cf796c8d759e2c465fa2cbfcf61608b81` |
| `frontend/beta/workspace.ts` | `65e763939c94f06dc3c211f2915a1b7e52b2b28f449dc0bc23453a1689e46c59` |
| `frontend/src/lib/connect/controller.ts` | `98680b552180f6155ef926f311260c9311284425f3f5e97d4cac9060d5a9c465` |
| `frontend/src/lib/connect/rtc.ts` | `87b4cbfdfa95e074d406dcbad1c37eea7dd752d9740d96ecf15a732892853d02` |
| `frontend/src/lib/connect/sas.ts` | `12e819276bc7f63afadcc38b4f1ec2fea6e2fdf6ae3e22a3bf851190533f97dc` |
| `frontend/src/lib/transfer/checkpoint.ts` | `78931df05429951a01445a6f4808bdd5609c9df08d245f48a3d7080cdeb0b8e4` |
| `frontend/src/lib/transfer/controller.ts` | `f10e96c879bbebd5ce2241b1dad7b85c71c10db6521a305fc716614aeaa7f18b` |
| `frontend/src/lib/transfer/hash.ts` | `a7a763d7f261e1d5012ad8ff01500ea724e67b0e62218833d33f279d77792141` |
| `frontend/src/lib/transfer/hash.worker.ts` | `f4aaad4fa10bb0963df7e15d9ccf487975bfa6d22fba887d3597706fc87cc2c4` |
| `frontend/src/lib/transfer/index.ts` | `b6e8ecdd7ea851cb8a7a0d3c6ce4512c74360eaee659dc00119f630c33fa3c3d` |
| `frontend/src/lib/transfer/manifest.ts` | `99fef57588409d505d6976312cbf1f6f69a7f75355ed879c3a2cd8c827ba8262` |
| `frontend/src/lib/transfer/output.ts` | `c160903d9e0338aa22a0f66343b2198cf3e185463ff8bb3b2cd51d291212d0e5` |
| `frontend/src/lib/transfer/ranges.ts` | `c9dd481acd52a237ba3c2d7b80fbfbd8d4df7d28c3516a6f7ca523f7b0eb2f69` |
| `frontend/src/lib/transfer/resume.ts` | `43b52d9a2cacc5e0539bfcad5bf1b22a34141785e3b3a8820c53c0ab03e4d01a` |
| `frontend/src/lib/transfer/storage.ts` | `755bc9f04f692df52b3d8de55cd8717896538bd29cc0d8edb123d1c61fd2549a` |
| `frontend/src/lib/transfer/transport.ts` | `2678363aba42405caba2d16271d2671b5fb281dc13b0550bb491234bfc7c2e9c` |
| `frontend/src/lib/transfer/types.ts` | `3c7be161e88a6fc8b63a3a550535a9b32dd5537f8ea1fa26471d369d0ba2d158` |
| `frontend/src/lib/transfer/wire.ts` | `d8328e6865c8d083637aa4f48f41f9ed19a934a38a1557d041a267efd7712698` |
| `frontend/src/lib/workspace/ChooseFiles.svelte` | `1bb1a9734450d5aeae141e34b8b8fb95a3ddae76548c91c188c517eb7bfdb195` |
| `frontend/src/lib/workspace/ConnectionDetails.svelte` | `095570073b47d938ec537dbfb7847d5f9564bfb4aa20c37661c2fc9cdc1a38bc` |
| `frontend/src/lib/workspace/Tailnet.svelte` | `16499a869a6c34c686c7e7ed5006a8b38b539a38cfa5a588aa8d7c80efd841b6` |
| `frontend/src/lib/workspace/TransferPanel.svelte` | `e5b16f585fb5a97e18c2ebab6ce753005a5ea2e3b26539f76602957bc85eba63` |
| `frontend/src/lib/workspace/display.ts` | `4b9cdf178f2fc85ce78654579d96d909d6981f46ac418c35461b9bd5c823fb7e` |
| `frontend/src/lib/workspace/invite.ts` | `041b04bb215e4f8211e64ac685c316a807d871f9aac3bb106e0202afb1689e1a` |
| `frontend/src/routes/app/+page.svelte` | `5bb297890d6a4fdae05b4ee837152afc9754a700c626ac1abe90da41295e7960` |
| `frontend/src/routes/app/workspace.css` | `c38f9c703907a67694939110af5d640696210621c163bc8da15326d73b9380d8` |
| `frontend/tests/transfer/controller.spec.ts` | `82884d5d2b6dc74cbbcea39621eb7774850c83822db3e4dea3c46941fcfb8223` |
| `frontend/tests/transfer/resume.spec.ts` | `c4806282ff629f67679e06cbf853735338b8cde23c0868059ddb0fdbc97107de` |
| `frontend/tests/transfer/storage.spec.ts` | `c09cd0d4b5c5ffb1ffa0a811d12db455c1bbba763dd745320bb7776c6b2f0d0f` |
| `frontend/tests/transfer/wire.spec.ts` | `a455ec75c0e6962b45131ff1059f285b9bb49574b6fa2bd5a7da2b434c13ca72` |
| `specs/005-durable-recovery/contracts/recovery.md` | `50cb6bf597a31ed5b853ae7418687593903db049434a94df5820b80e4414ba65` |

## Recheck of remediation · 2026-12-26

### Sender completion — addressed

The transfer controller now enters `awaiting_completion` after the final
per-file verification and queries the current share's completion status.
The receiver retries its separate attestation. The connection controller
checks the current approved request when querying completion. The UI exposes
a retry action and preserves the distinction between verified files and
confirmed closure. See [controller](../../frontend/src/lib/transfer/controller.ts#L875),
[connection controller](../../frontend/src/lib/connect/controller.ts#L376)
and [workspace](../../frontend/src/lib/workspace/TransferPanel.svelte#L239).

### Safe output — mitigated with explicit filesystem limits

The selected output folder gets an `INCOMPLETE - DO NOT USE` marker before
any files are written. The controller verifies the partial before promotion.
Private filesystem move is used where available. The native folder fallback
checks the destination again before closing the staged stream and rehashes
the result. It removes only an unchanged empty placeholder and keeps the
marker until all files are verified. See [storage](../../frontend/src/lib/transfer/storage.ts#L327).
The native fallback can still expose an empty final name during promotion.
The marker and conservative cleanup mitigate that limitation. Browser APIs
cannot atomically exclude another local process from creating a file in the
same path. Avoid concurrent writes to the destination folder.

### Quota and checkpoint cost — addressed with limits

The UI labels the estimate as browser storage quota and tells users to
check the destination drive separately. [Checkpoint sizing](../../specs/005-durable-recovery/checkpoint-sizing.md)
documents the adaptive batch size and the possibility of retransmitting a
large open batch. The model bounds automatic reopen counts for sequential
writes. Actual filesystem cost and power loss remain dependent on the host.

### Evidence reviewed

The supplied full scale log records a signed in transfer of 2,148,532,261
bytes with a matching independent streamed digest. The retry UI log reports
three passing cases. The earlier ZIP recovery run had one failure and five
passes. Its failure concerned the missing completion report scenario, so
that run alone does not establish the final result. The promotion log
reports 26 passing browser cases across Chrome and Firefox, including
placeholder cleanup, changed destination preservation, corrupt partial
rejection, crash recovery and marker removal. These are supplied results.
This reviewer did not run live tests. Native picker permissions, power loss
and separate physical networks remain unverified by this review.

### Recheck input hashes

| File | SHA-256 |
|---|---|
| `.specify/memory/constitution.md` | `d113ae2403882a649cf5049878a61d6bc183f876199e2714b1bb4d2936d1c244` |
| `Devdocs/PRD.md` | `219c87d6f005dfae9163bbf234568c31c4664c821ff7e63b6dd7d9b51f6bd10e` |
| `Devdocs/adr/005-recovery.md` | `6dfc77c54efe0b6d83652625219f1c7520f1e4100bd57ca599a4c509909ff0a0` |
| `frontend/beta/connection-harness.ts` | `6a8446fe6e6ac3901fa74ed1bc7091ace7cf5be1231053ab53c00520a615211c` |
| `frontend/beta/connection.spec.ts` | `443e40fbc0ee7f1058454ca4a5f445b7d0477e3f7b68ccfa959839a57cc0ab5b` |
| `frontend/beta/identity.spec.ts` | `8e916f60b2e0b52bc06e95f09db31029fff4d71bba1aa99ce3f7002cb9129abc` |
| `frontend/beta/large.spec.ts` | `db3f89c41a9b24f7ed35a808ee2c6c32644af171ce5988f810e9f2ef530ca561` |
| `frontend/beta/recovery.spec.ts` | `b42c03044d86aa961ffb31a46782d1030668b94531ad3c8657f0db664b0172b4` |
| `frontend/beta/site.spec.ts` | `01d024f763e9c810e7f588f7bce71ca38b497ffa0ec061e9f9ce8d88e1bd530c` |
| `frontend/beta/storage.spec.ts` | `6b3fd4d12d58f4bffac90a92746fceb3c807056f3949103b13d1a36af081cd47` |
| `frontend/beta/transfer.spec.ts` | `673a21943a30413f14e1956685c90c07c83c41ca056d35296f687ccb4a5f63be` |
| `frontend/beta/workspace.spec.ts` | `b4a8961414b9e57ea0ffad1d60a6e1555a1edefcc20f679acc61806e462b566d` |
| `frontend/beta/workspace.ts` | `08993bd549671da6dd608c0372e471ac89d6fdbbeba67948499dadc85c0a387a` |
| `frontend/src/lib/connect/controller.ts` | `b8e4a850a1e87d1fa5b4e6907105fa3708c2543091e1909bdea70ccc83abde4f` |
| `frontend/src/lib/connect/rtc.ts` | `87b4cbfdfa95e074d406dcbad1c37eea7dd752d9740d96ecf15a732892853d02` |
| `frontend/src/lib/connect/sas.ts` | `12e819276bc7f63afadcc38b4f1ec2fea6e2fdf6ae3e22a3bf851190533f97dc` |
| `frontend/src/lib/transfer/checkpoint.ts` | `7685f91775f2d129d611d55db4844e869b98aa93c19082eff92826ec1172fb1e` |
| `frontend/src/lib/transfer/controller.ts` | `52ea5fbf21cf65ea795e1f627ee34179c1c3e2cb86118558ee19e2e439ed855a` |
| `frontend/src/lib/transfer/hash.ts` | `a7a763d7f261e1d5012ad8ff01500ea724e67b0e62218833d33f279d77792141` |
| `frontend/src/lib/transfer/hash.worker.ts` | `f4aaad4fa10bb0963df7e15d9ccf487975bfa6d22fba887d3597706fc87cc2c4` |
| `frontend/src/lib/transfer/index.ts` | `b6e8ecdd7ea851cb8a7a0d3c6ce4512c74360eaee659dc00119f630c33fa3c3d` |
| `frontend/src/lib/transfer/manifest.ts` | `2ce683d7860573a9b78fe58f3bb69a74f78de3f84e3ba41c1200694cfa5881ca` |
| `frontend/src/lib/transfer/output.ts` | `390772577c773e8454982920c0a7104e44ab67bff025b8af16d01e3f11697609` |
| `frontend/src/lib/transfer/ranges.ts` | `2ba8dabe2d16825d0534d478cacc5b94d93c8a76a028718ff97ea1c1cd7289d6` |
| `frontend/src/lib/transfer/resume.ts` | `43b52d9a2cacc5e0539bfcad5bf1b22a34141785e3b3a8820c53c0ab03e4d01a` |
| `frontend/src/lib/transfer/storage.ts` | `51767dcfdf7372ce9fd2a8717746bab56161a95790f6c6a79190404a3e1c54a4` |
| `frontend/src/lib/transfer/transport.ts` | `7757bc869bb2fcb00f4d84c0f3aa5fef1d84c17ae614a1808a9c5119a729ea60` |
| `frontend/src/lib/transfer/types.ts` | `a98edb056982ac6ae8c209d24ea7426ce71a6726712c6a31d45f81f61303f1e3` |
| `frontend/src/lib/transfer/window.ts` | `79b2d2e06eaad715baf829a27423cdb7d3dec5eb1a827718aeafd51b138172e2` |
| `frontend/src/lib/transfer/wire.ts` | `d8328e6865c8d083637aa4f48f41f9ed19a934a38a1557d041a267efd7712698` |
| `frontend/src/lib/workspace/ChooseFiles.svelte` | `1bb1a9734450d5aeae141e34b8b8fb95a3ddae76548c91c188c517eb7bfdb195` |
| `frontend/src/lib/workspace/ConnectionDetails.svelte` | `095570073b47d938ec537dbfb7847d5f9564bfb4aa20c37661c2fc9cdc1a38bc` |
| `frontend/src/lib/workspace/RecentShares.svelte` | `faec7da4b6d25a8196137d56958220b597a5cef3ec257dbd13019588512af49f` |
| `frontend/src/lib/workspace/Tailnet.svelte` | `16499a869a6c34c686c7e7ed5006a8b38b539a38cfa5a588aa8d7c80efd841b6` |
| `frontend/src/lib/workspace/TransferPanel.svelte` | `ea1439ef6fd47271b5d4e391d26197a831c5c88ae67a6d7afbb4873e266838d5` |
| `frontend/src/lib/workspace/display.ts` | `4b9cdf178f2fc85ce78654579d96d909d6981f46ac418c35461b9bd5c823fb7e` |
| `frontend/src/lib/workspace/invite.ts` | `041b04bb215e4f8211e64ac685c316a807d871f9aac3bb106e0202afb1689e1a` |
| `frontend/src/routes/app/+page.svelte` | `fca8036f03289867be098266c38d49dac935cc71be7905d040c11c14a4bc9359` |
| `frontend/src/routes/app/workspace.css` | `c38f9c703907a67694939110af5d640696210621c163bc8da15326d73b9380d8` |
| `frontend/tests/transfer/controller.spec.ts` | `95b3ab1988dd5e6971e112a7d470388f6a29bc8c448d8a7b30e52e6ee420634d` |
| `frontend/tests/transfer/resume.spec.ts` | `c4806282ff629f67679e06cbf853735338b8cde23c0868059ddb0fdbc97107de` |
| `frontend/tests/transfer/storage.spec.ts` | `bc817db32f5aef64a7c9671e6236e86c0444bdace9fee5c0f77fcc1811ecdf02` |
| `frontend/tests/transfer/transport.spec.ts` | `e4596ad8e224045f31ea09d9a89304d7573de0d478f5a2da4c8d1d0cdc7ba4e9` |
| `frontend/tests/transfer/window.spec.ts` | `be2dc1b90962f893d5457080283134c2948d2e94f6dc3a051a524e0670e6c2b2` |
| `frontend/tests/transfer/wire.spec.ts` | `a455ec75c0e6962b45131ff1059f285b9bb49574b6fa2bd5a7da2b434c13ca72` |
| `specs/005-durable-recovery/checkpoint-sizing.md` | `b9468e32ede0b08e867ac787fa0744eb5cd97a33c6190ccf69556e92cdc05fa7` |
| `specs/005-durable-recovery/contracts/recovery.md` | `e9b950bbc8eac888a930bc1c11e661da63f4f28b1b91a502af0f73a62fca0d0e` |

## Final source recheck · 2026-12-26 07:06 UTC

The receiver reports bounded progress for reading, checking and saving.
The UI shows the current stage and only marks each file verified after
the hash and output checks succeed. Sender completion still waits for
the service's attestation. The new memory warning uses the PRD's 500 MB
threshold, and the origin quota notice distinguishes the destination drive.
No new severe safety, integrity or recovery issue was identified in the
reviewed source.

The native folder fallback retains the incomplete marker through copying
and verification. It checks the destination before closing the writer,
and removes only an unchanged empty placeholder on failure. Browser file
APIs still have a race with independent local writers. The marker remains
the user-visible warning until every output verifies. Adaptive checkpoints
reduce repeated reopens while increasing possible retransmission after
a crash. Quota failure preserves the recoverable state where available.

The supplied native-folder3 log records one passing native directory
case, following a failure in native-folder2. The supplied scale log
shows progress through at least 3,789,553,664 bytes; this excerpt alone
does not establish its final result. These are local results supplied by
the owner. This review ran no live tests. Native permissions on other
platforms, power loss and physical network behavior remain unverified.

### Final input hashes

| File | SHA-256 |
|---|---|
| `frontend/src/lib/transfer/controller.ts` | `e2923d55e3247a88a8c3df525bc4c98de5c0bdf4da8116c39ca3bd2fefac7dd0` |
| `frontend/src/lib/transfer/storage.ts` | `c4840ea8dd43208e00342038cfcfba43d90c8cb69016098e6ba067d8531d0756` |
| `frontend/src/lib/transfer/output.ts` | `e8f74ad824ef7e55a2107d9ebc45fba6f851fe9fef44604bd6ec9f9085b4870c` |
| `frontend/src/lib/transfer/types.ts` | `ff6b1ab41e5e6b99e843964ef9d4bf483840500819840ad5df084db11945de69` |
| `frontend/src/lib/workspace/TransferPanel.svelte` | `fb3d0b8b0d3210db8fc3620f7f3e28d260120d60c003895164ad4b381e992a9c` |
| `frontend/src/routes/app/+page.svelte` | `76c2a98cfccfc03531a04be73f98f3ba7ce3efdd48a9c14bf1c2d703c5f4e880` |
| `frontend/src/lib/connect/controller.ts` | `ffeb781a50819b17e2d39abaf7c8e304afc959f9019cbcb0f690c9e7ebb00ec0` |
| `frontend/tests/transfer/storage.spec.ts` | `bc817db32f5aef64a7c9671e6236e86c0444bdace9fee5c0f77fcc1811ecdf02` |
| `frontend/beta/native-folder.spec.ts` | `b1c515cdca44d589f1ac6ceb40f01587d65f7637bc45cd94eb6b844a93d0725b` |
| `frontend/beta/storage.spec.ts` | `6b3fd4d12d58f4bffac90a92746fceb3c807056f3949103b13d1a36af081cd47` |
| `frontend/beta/recovery.spec.ts` | `b42c03044d86aa961ffb31a46782d1030668b94531ad3c8657f0db664b0172b4` |
| `specs/005-durable-recovery/checkpoint-sizing.md` | `b9468e32ede0b08e867ac787fa0744eb5cd97a33c6190ccf69556e92cdc05fa7` |

## Diagnostic delta recheck · 2026-12-26 07:22 UTC

The local export uses typed event names and numeric aggregates. Acknowledgements
are grouped by file number and the bounded log retains the start and reports
omitted entries. No filename, account, token or payload is included by the
reviewed callers. The UI hides the rate during pauses and displays a fresh
estimate after resumed progress. The periodic tick clears stale estimates.

One medium performance consideration remains. The rolling rate retains a
sample per progress event over 30 seconds. Fast transfers with small chunks
can create a large array and repeated shifts. Fixed time buckets would bound
the sample count while preserving the rolling estimate. This is a performance
risk, with no observed runtime failure established by this source review.

### Delta input hashes

| File | SHA-256 |
|---|---|
| `frontend/src/lib/transfer/log.ts` | `fe06d83ba09e70147420ae566a259d26b79ea6f085648e68622918b0a35264bc` |
| `frontend/src/lib/transfer/rate.ts` | `77b869187f656ed2fa48e57ccc758b3fd14268201ab36517d06b60eb4556f58b` |
| `frontend/src/lib/transfer/controller.ts` | `c5afc5c979a6690b985b82593bba05cdf5d030657e57158aa2aa137d1f8c358a` |
| `frontend/src/lib/workspace/TransferPanel.svelte` | `3558c44c6b69b30248ad5ab0f53c26c0a7720ad96aebd3b272e1ba8ec143a79f` |
| `frontend/tests/transfer/log.spec.ts` | `dbe69a93af8ed38274f14c3375f7de6f7cca1eb227c10fc21466044d78e132c5` |
| `frontend/tests/transfer/rate.spec.ts` | `99fd6c87d63ff12eea8ed9a557b3f5685eed9fff61c14e34fc24d6676c56d384` |
| `frontend/tests/transfer/controller.spec.ts` | `05d5925d3176ead9a462420b2a9c5b22151e346d726c7db4290b9c6ff26a905a` |

## Rate sampling recheck · 2026-12-26 07:40 UTC

The rate sampler now coalesces progress events into 100 ms buckets while retaining the initial baseline and trimming the 30-second window. This bounds the sample history to approximately 302 points and addresses the earlier performance concern. The supplied 120,000-event test checks the bound and the resulting rate. Source review found no remaining material issue in this change. No runtime tests were run by this reviewer.

| File | SHA-256 |
|---|---|
| `frontend/src/lib/transfer/rate.ts` | `53aeef7c8578202a0803d3e099f7a9a7e5fd8cd760cf8f1f40ec4afe82027302` |
| `frontend/tests/transfer/rate.spec.ts` | `5b72b80d22a8268e9a657afb3413ade9c3ae3bf0187146e79337e39200f134a1` |
