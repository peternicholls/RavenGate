# Implementation plan — Durable recovery

**Status** Implemented for local testing after the Phase 004 browser and verification checks. See [spec](spec.md) and
[recovery contract](contracts/recovery.md).

## Design

Add a versioned IndexedDB metadata repository, File System Access output
adapter, exclusive writer coordination, checkpoint validator, recovery
orchestrator and sanitised local diagnostics under
`frontend/src/lib/transfer/`. Keep the existing transfer engine independent
of storage details. Use a memory output adapter for session-only fallback.
No file bytes enter the server or IndexedDB.

The key ordering is write, close, checkpoint. File System Access writes may
be staged until close. A reopened output is validated against recorded chunk
digests before its ranges are advertised. Bound checkpoint batches and worker
buffers, and perform validation in the background. On quota or permission
failure, preserve the last valid checkpoint and explain fallback. A
sender's selected source handle or file may require fresh permission or
reselection; verify the source hash and manifest before reuse.

## Verification

Use fake IndexedDB and output adapters for deterministic crash injection, then
exercise actual browser file handles in a disposable profile. Test before
write, after write before close, after close before checkpoint and after
checkpoint. Test revoked permission, modified output, concurrent tabs,
eviction, malformed maps, reconnect storms and trust-gate expiry. Cross-check
final output SHA-256 against an independent implementation.

Measure recovery latency, duplicate rate and memory on actual synthetic
transfers. Test desktop Chrome/Edge where available, Firefox session-only
fallback and Safari/mobile limitations. Record precise versions and missing
cells. Browser quota estimates do not guarantee physical disk space.

## Risks

Repeated `keepExistingData` writes can copy large files on some browsers.
Measure batch sizes with realistic file sizes and document trade-offs.
A handle can reference an externally modified file, so identity alone
cannot validate ranges. Fail safe when permissions or contents cannot be
verified. Cross-tab leases must prevent split-brain writers after suspension.

## Requirement trace

| Source requirements | Planned coverage |
|---|---|
| FR-RESUME-001..005 | D005-01/02, T005-01..04 |
| FR-RESUME-006..009 | D005-07, T005-02/08 |
| FR-RESUME-010..011, PROT-TYPE-009..010, PROT-FLOW-006 | D005-04/05, T005-05/06 |
| FR-RESUME-012..016, SM-SENDER-003..004, SM-RECEIVER-004 | D005-02/03/06, T005-03..07 |
| SM-RECONNECT-001..003, NFR-REL-001..005 | D005-04/05, T005-05/06/10 |
| NFR-SEC-001..002 and 004 | D005-01/03/08, T005-01/04/09/11 |

The [F3 checkpoint experiment](../../experiments/feasibility/f3-checkpoint/README.md)
demonstrated the close-before-checkpoint ordering, missing/locked handle
failure and modified-content detection in Chrome OPFS. Native user-selected
output permissions, power loss and the complete browser matrix remain open.
