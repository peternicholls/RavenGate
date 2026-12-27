# Recovery contract

[PRD §8 and Appendix A.3](../../../Devdocs/PRD.md) and
[ADR 005](../../../Devdocs/adr/005-recovery.md) govern recovery. The
[Phase 004 wire format](../../004-direct-transfer/contracts/wire.md) carries
these controls on the verified channel only.

## Persisted metadata

Use a versioned IndexedDB record keyed by issuer/subject binding, share ID,
manifest identity and file ID. Store manifest metadata, expected SHA-256,
output handle/identity, sparse inclusive committed ranges and per-chunk
verification digests needed to validate the checkpoint. Store no file bytes,
tokens or cryptographic session state. Store only necessary identity binding,
and remove records on completion, cancellation or explicit discard.

The manifest identity is a standard SHA-256 of the canonical UTF-8 manifest
representation with ordered files and fixed field order. A filename alone is
insufficient output identity. Keep the actual FileSystemFileHandle where
supported, verify `isSameEntry` for a reselected handle, check current permission
and size, and rehash each advertised range against stored chunk digests.
Treat digest mismatch, missing permission or schema inconsistency as untrusted.
Hash state is never serialized. Recompute final whole-file digest from output.

## Checkpoint ordering

Serialize output writes and metadata commits per file. Open a writable stream
with `keepExistingData: true` when preserving committed output. Seek/write
only validated in-range chunks. Close the stream before committing the new
ranges to IndexedDB. The browser may stage writes until close. Reopen for
the next batch. Use a bounded checkpoint batch to limit repeated file copies.
If closing or metadata persistence fails, advertise only the previous
validated checkpoint, or degrade to session-only. After a crash between close
and metadata commit, retransmit the unrecorded range at its original offset.

Use Web Locks with an exclusive per-output lock where available, or an
equivalently transactional expiring lease with fencing. Hold ownership
through write, close and checkpoint. A second tab must not write the same
output concurrently. If exclusivity cannot be established, refuse persistent
recovery. Browser user activation is required for permission prompts.

## Resume exchange

Type 0x09 `resume_offer` is session-scoped JSON with
`{manifest_id, transfer_id, files:[{file_id, acknowledged:[[start,end]]}]}`.
Type 0x0A `resume_accept` is session-scoped JSON with
`{manifest_id, transfer_id, files:[{file_id, committed:[[start,end]]}]}`.
Identifiers must match the accepted active manifest and transfer. Both
messages use bounded batches with `part` (zero-based) and `parts` fields;
assemble only a bounded number of parts and reject duplicate conflicting
parts, overlaps, out-of-range indices, unknown files and stale IDs. Each
control frame is at most 256 KiB. Require all parts before resuming.
The receiver's validated committed map is authoritative. The sender
retransmits every missing index, at the manifest's original offset, even if a
pre-disconnect ACK claimed it. For session-only recovery use the live
receiver's accepted range map and mark the result non-durable.

The Phase 003 controller must establish a fresh current verified channel
before exchange. Approval carries over only while server-authoritative
identity and share state remain valid. Every new DTLS connection requires
bilateral SAS. If the service cannot confirm gates, no transfer or resume.
Service interruption alone does not interrupt an intact direct channel.

## Recovery states

`TRANSFERRING → RECONNECTING → RESYNC → TRANSFERRING` is the normal path.
Backoff is bounded by three attempts and 30 seconds total. The first loss
starts the clock. A transient disconnected event may be allowed a short
grace period; a failed/closed channel immediately enters recovery. A fresh
user-driven refresh recovery starts a new connection window. Exhaustion,
invalid state, mismatch, cancellation and expiry are terminal for that
attempt. Preserve only a valid checkpoint if the user elects a later retry.

## Completion

The receiver reports completion only after every file verifies. The sender
waits for every direct per-file verification and a positive authenticated
service closure status for the same approved request. A missing response or
negative status leaves both parties in the confirmation state. Verified local
files remain available. Successful confirmation clears local recovery metadata.
