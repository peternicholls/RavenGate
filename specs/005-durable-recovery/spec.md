# Feature specification — Durable recovery

**Phase** 005, Sprints 8–9. **Status** Implemented for local testing. See [evidence](evidence.md). **Created** 2026-12-26.

## Scope

Recover direct transfers across temporary connection loss and, where supported,
page refresh. Persist only metadata in IndexedDB. File bytes remain on the
recipient's chosen local output or in memory for session-only fallback.
[Phase 004](../004-direct-transfer/spec.md) supplies the verified-channel
transfer protocol. [The recovery contract](contracts/recovery.md) defines
checkpoint ordering and the resume exchange.

## User scenarios

1. **P1 — Recover a refresh.** On a supported desktop with a usable output
   handle and metadata store, reconnect to the same live share, re-establish
   identity and fresh bilateral SAS, then retransmit only uncommitted ranges.
   A sender reselects source files if browser access was lost.
2. **P1 — Recover a network interruption.** Both peers reconnect within the
   bounded recovery window, reconcile acknowledged ranges and finish with the
   original whole-file digest.
3. **P1 — Restart safely.** Missing, changed, revoked or untrustworthy output,
   stale share, rejected trust or inconsistent metadata never produces a
   false resume. Explain the affected file and safe next action.
4. **P2 — Continue with limited storage.** Warn before a large transfer
   without FSAPI and when available browser quota is below 110% of the
   manifest size. Where IndexedDB is unavailable, disclose session-only
   recovery. Keep file bytes out of IndexedDB.

## Functional requirements

- **D005-01** Persist versioned manifest, file hashes, output identity,
  authenticated share and approved-request binding and sparse committed ranges in IndexedDB.
  Save no file bytes, credential, SAS or crypto key in that database.
- **D005-02** Commit output before checkpointing corresponding ranges.
  Validate output identity and checkpoint contents after reopening. Advertise
  only validated committed ranges on refresh. Retransmit all other chunks at
  their original offsets. Changed output or uncertain durability restarts
  the affected file with user notice.
- **D005-03** Require current authenticated identity and valid live approval.
  Refresh creates new DTLS fingerprints and requires both peers to derive
  and confirm a fresh SAS before any resume frames or file bytes. Expired,
  closed, revoked or unapproved shares cannot resume.
- **D005-04** Reconnect through RECONNECTING, RESYNC and TRANSFERRING.
  Allow at most three attempts and 30 seconds total for a transient loss;
  use bounded backoff, cancellation and a visible terminal error. Refresh
  may require human confirmation after the connection deadline, so start a
  fresh bounded connection window when the user actively resumes.
- **D005-05** Reconcile receiver authoritative ranges with sender offers.
  Duplicate writes must be idempotent and conflicting duplicates rejected.
  Hash the complete durable output after resuming. Report completion only
  after all files verify.
- **D005-06** Preserve share-created, waiting, transfer and completion UI
  state across refresh where capabilities permit. Never reuse cached SAS
  confirmation. Recover server-authoritative state before rendering a live
  action. Coordinate one writer per output across tabs.
- **D005-07** Use storage estimates and show the 110% quota warning. Without
  FSAPI use memory and offer downloads on successful verification. Warn
  before files over 500 MB, with explicit user consent or safe refusal if
  memory is insufficient. Firefox and Safari/mobile follow their stated
  capability tiers.
- **D005-08** Record bounded local diagnostics for reconnect attempts,
  latency, duplicates and abort causes without filenames, bytes, credentials,
  addresses or SDP. Provide user-readable recovery status and export only
  sanitised diagnostics.

## Acceptance

- Interrupt before output close, after close before metadata commit and after
  checkpoint commit. Only validated committed ranges are skipped.
- Reopen a real disposable local output across refresh. Test revoked
  permission, changed content, missing output, schema/manifest mismatch,
  exhausted quota, absent IndexedDB and concurrent writers.
- Reconnect after network loss and tab suspension, including simultaneous
  retries, stale attempts, three failures and deadline. No bytes before fresh
  bilateral SAS; no false completion after cancellation or mismatch.
- Test original-offset retransmission and final SHA-256 in both directions
  with synthetic multi-file data. Record browser capabilities and untested
  cells explicitly.

## Boundaries

The browser may evict storage or revoke permissions. No guarantee applies to
unsupported browsers or a missing matching output. Server state contains no
file bytes. Application-layer E2EE is deferred to Phase 006.
