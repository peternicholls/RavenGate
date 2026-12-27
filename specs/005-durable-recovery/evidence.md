# Phase 005 local evidence

**Date** 2026-12-26. All data is synthetic. Browser tests use local origins.

## Results

- `npm run test:unit -- --run tests/transfer` covers live reconnection,
  pause during recovery, changed peer denial, source reselection and
  validation, pending offers during user review, sparse map bounds,
  conflicting messages, late persistence failure and authoritative completion
  retry. A sender without a positive service status never shows completion.
- [Storage browser tests](../../frontend/beta/storage.spec.ts) passed 14
  cases in Chrome and each tested Edge build. They cover close-before-checkpoint,
  changed output, exclusive writers, different peers, denied permission,
  changed manifests, and unavailable IndexedDB. The tests use OPFS handles.
- [Simultaneous page loss](../../experiments/feasibility/transfer-browser/recovery.mjs)
  passed on Chrome 159 with independent browser contexts. A 34 MiB + 37 B
  file had 18 MiB acknowledged before both pages closed. The receiver
  restored its last committed checkpoint, the sender reselected its source,
  and 18,876,044 bytes crossed the new channel including framing. The final
  file matched an independent Node/OpenSSL SHA-256. [Result](../../experiments/feasibility/transfer-browser/recovery-results-2026-12-26.json).
- [Authenticated connection tests](../../frontend/beta/connection.spec.ts)
  exercise fresh SAS and same-approval reconnection across browser types.
  The application [recovery tests](../../frontend/beta/recovery.spec.ts)
  exercise separate sender and receiver refreshes with the public UI.
- The [native Chromium trial](../../Devdocs/Beta/native-folder-evidence.md)
  used a real chooser, write permission, a 34 MiB + 107 B file and an
  interrupted recipient. Both sentinel files survived, the saved digest
  matched and the warning was removed after successful verification.
- A private-mode profile ran out of space near 2,000 MiB in an earlier
  scale trial. The [low-space exercise](../../frontend/beta/recovery.spec.ts)
  injected a quota error after a checkpoint. It preserved the marked
  folder and allowed a restart in a different folder. A disposable
  disk-backed profile completed the [larger trial](../004-direct-transfer/evidence.md).

The [suspension test](../../frontend/beta/lifecycle.spec.ts) paused JavaScript for six seconds separately on each side. A timer gap confirmed the suspension. The downloaded 12 MiB + 37 B payload matched its original. A preliminary request to freeze a visible headless page fired no freeze event and the timer kept advancing. The successful test makes a narrower claim about paused execution. It does not establish OS sleep, background tab eviction or mobile recovery.

## Safety and scope

The local recovery key binds the share, local account and approved request.
A replacement recipient cannot read a previous recipient's checkpoint.
A new connection requires a fresh verified SAS. The sender rehashes
reselected sources. The receiver validates the matching local output and
advertises only closed, checkpointed ranges. IndexedDB contains metadata and
chunk digests, never file bytes. File output is created in a uniquely named
local folder, with temporary partial files and exclusive writer coordination.
Final outputs are verified before being presented as complete.

The control plane records receiver attestation. The sender requires both
direct per-file verification messages and a positive service closure status.
A failed report retains the local recovery record and exposes retry.
Successful closure clears the record. Verified local downloads remain
available while closure is unconfirmed.

## Limits

The automated desktop matrix uses OPFS in disposable browser profiles. Only
the separate Linux Chromium test exercised a native picker. The macOS and
Windows permission dialogs, physical disk exhaustion, power loss, filesystem
eviction, separate devices, WAN paths and the full latest-two browser matrix
remain unverified. A browser may stage writes until close. Finalizing a local
file can require temporary space for a second copy. Browser storage can be
revoked or removed. Old untrusted partial folders are left untouched for the
user to inspect and remove.
