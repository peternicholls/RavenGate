# Implementation plan — Direct transfer

**Status** Implemented for local testing after Phase 003 trust and identity checks. See [spec](spec.md) and
[wire contract](contracts/wire.md).

## Architecture

Implement TypeScript modules under `frontend/src/lib/transfer/` for strict
binary codec, incremental frame parser, serial transport, manifest validation,
range sets, window/ACK tracking, worker hashing and transfer orchestration.
The engine accepts a current verified channel and negotiated size from the
Phase 003 connection controller. It never opens a server upload. Expose
immutable state snapshots, per-file progress, cancellation and a terminal
result to the Svelte UI. Worker code reads no more than 4 MiB per slice and
yields between updates. Pin `@noble/hashes` 2.5.1 as approved by ADR 004.

Keep logical frame size separate from physical SCTP message size. The
[local probe](../../experiments/feasibility/f2-transfer-size/probe.mjs)
tests browser delivery with synthetic data. Use 16 KiB bounded transport
pieces, a serial parser and channel backpressure. This allows the specified
1 MiB logical default even when SCTP cannot send a 1 MiB message.

## Verification

Unit-test byte vectors, strict decoding, arithmetic and state transitions.
Cross-check hashes against Node/OpenSSL and known answers including empty,
one-byte, 64-byte, 4 MiB and slice boundaries. Test cancellation and worker
responsiveness. Exercise actual browser pairs with independently generated
synthetic files, including lost channels, duplicates and malformed frames.
Measure both directions, negotiated limits, peak buffers, throughput and
worker memory. Record actual browser versions and untested cells. Use no
external relay or real user files.

## Risks

Browser SCTP limits vary and send() returning does not prove delivery.
A malicious peer controls lengths, offsets and names. Bound allocation and
validate before writing. Large receiver memory fallback needs an explicit
warning above 500 MB, and must reject if insufficient memory is likely.
Use Phase 005 for durable output and reconnect. Security review must cover
trust boundaries, memory exhaustion and output path traversal.

## Requirement trace

| Source requirements | Planned coverage |
|---|---|
| FR-TRANSFER-001..002, 008, 010 | D004-02, T004-04 |
| FR-TRANSFER-003..005, 009, PROT-FLOW-001..004 | D004-04, T004-06 |
| FR-TRANSFER-006..007, PROT-FLOW-005 | D004-05/06, T004-05/07/08 |
| PROT-FRAME-001..008, PROT-TYPE-001..008 and 011..012 | D004-03, T004-02/03 |
| PROT-BOUNDS-001..004 | D004-02/03, T004-02/04 |
| PLAT-ICE-001..005, PLAT-DATA-001..002, FR-TAILNET-005 | D004-01, T004-01/08 |
| SM-SENDER-001..002, SM-RECEIVER-001 and 003 | D004-01/06/07, T004-08/09 |
| NFR-PERF-001..002, NFR-SEC-001..002 and 004..005 | D004-01/03/05/07, T004-05/10/11 |

The [F2 experiment](../../experiments/feasibility/f2-transfer-size/README.md)
and [hash verification](../../experiments/feasibility/streaming-hash/NOBLE-VERIFICATION.md)
support the proposed transport and worker choices. They are local feasibility
evidence and do not mark any product task complete.
