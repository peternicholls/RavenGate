# Feature specification — Direct transfer

**Phase** 004, Sprints 6–7. **Status** Implemented for local testing. See [evidence](evidence.md). **Created** 2026-12-26.

## Scope

Transfer one or more user-selected files over the already approved, bilaterally
SAS-confirmed WebRTC channel. The control plane receives no file bytes or
manifest content. Use the PRD v1 frame format and direct-only STUN policy.
Refresh-persistent recovery is Phase 005, app-layer encryption is Phase 006.
See [the requirements](../../Devdocs/REQUIREMENTS.md), [Phase 004](../../Devdocs/SprintPhases/004-direct-webrtc-data-plane-mvp.md)
and [the framing contract](contracts/wire.md).

## User scenarios

1. **P1 — Send a file.** With a live trusted channel, the sender selects a file,
   the receiver accepts its manifest and chooses a destination, and the file
   arrives at the original size and with the advertised SHA-256. Neither
   browser shows completion before receiver verification.
2. **P1 — Send several files.** Each file has separate progress and
   verification. The receiver reports share completion only when every
   accepted file verifies. Repeated completion does not close twice.
3. **P1 — Stop safely.** A mismatch, invalid frame, rejected manifest, lost
   trust, unsafe output path, or blocked direct connection stops transfer.
   A partial file is never presented as complete.
4. **P2 — Maintain a responsive interface.** Large files are hashed in a
   cancellable worker, chunks are bounded, and a slow receiver applies
   backpressure. The user can cancel without leaving a live channel.

## Functional requirements

- **D004-01** Accept only a reliable ordered channel labelled `transfer`
  with protocol `p2p-transfer-v1`, scoped to the current approved and
  bilaterally confirmed attempt. Reject stale channels and all frames before
  the gate. Reuse Phase 003 connection setup with STUN only and no TURN.
- **D004-02** Exchange and validate a manifest with sequential uint64 file IDs
  starting at 1, safe file names, sizes at most 1 TiB, SHA-256, chunk count and
  chunk size 64 KiB–4 MiB, default 1 MiB. Empty files have zero chunks.
  Reject invalid/oversized manifests and unavailable storage before sending.
- **D004-03** Implement all v1 frame types in Appendix B except the Phase 005
  resume pair. Split each logical frame over bounded ordered SCTP messages;
  never interleave frames. Reject unknown versions, types, invalid flags,
  lengths, offsets, indices, JSON, or state transitions.
- **D004-04** Use sparse inclusive ACK ranges and missing index lists, with
  at most 4 KiB of ACK JSON per frame. Split larger maps. Bound outstanding
  chunks, buffered channel bytes, retries and receiver work. Grow the
  window by two per clean RTT up to the configured cap, halve on NACK.
- **D004-05** Compute the sender and receiver whole-file SHA-256 in a
  cancellable dedicated worker using the pinned streaming implementation.
  Compare manifest, completion digest and actual output. A mismatch is
  terminal for the file and share transfer.
- **D004-06** Send keepalive every 15 seconds while connected. Validate
  per-file completion before reporting the entire manifest complete.
  The receiver alone attests whole-manifest completion to signaling.
- **D004-07** Report per-file progress, cancellation, actionable direct-path
  failure and safe output handling. Release buffers and worker resources on
  every terminal path. Do not log file content, names, SDP or addresses.

## Acceptance

- Transfer empty, boundary-size, multi-file and multi-GiB synthetic files
  with matching independent SHA-256, in both directions on supported pairs.
- Exercise exact framing boundaries, split headers/payloads, malformed
  lengths, partial messages, oversized input, unknown state and duplicate
  delivery. No bytes flow before current bilateral confirmation.
- Exercise receiver throttling, NACK, duplicate chunks, cancellation,
  browser disconnection, timeout and hash mismatch. No incorrect completion.
- Measure negotiated SCTP limits and delivery on real browsers in both
  directions. Record version, scope and failures in [F2](../../Devdocs/Sprint01/evidence/F2.md)
  or a dated successor. Same-host results do not establish physical LAN or WAN.
- Verify bounded buffers and worker cancellation, using known-answer and
  Node/OpenSSL cross-checks. Record observed sizes and limitations.

## Assumptions and dependencies

Phase 003 delivers current gated channels and a share completion attestation
interface. Phase 005 adds durable output and recovery. Phase 007 supplies the
full video controls and diagnostics at the v1 gate. The sender retains original
files only with the user's permission. Browser-selected download names are
sanitised, with collisions handled explicitly.
