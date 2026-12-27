# Direct transfer wire contract

Source [PRD §5.3 and Appendix B](../../../Devdocs/PRD.md), [ADR 010](../../../Devdocs/adr/010-framing.md).
This contract keeps the PRD's logical frame encoding. SCTP message boundaries
carry consecutive portions of one logical frame. The sender serialises all
frame writes and may split anywhere, including within a header. The receiver
consumes the ordered byte stream incrementally. No frame may be interleaved.
Discard an incomplete frame when the channel closes. Reject extra malformed
bytes, excessive lengths and unexpected state before allocating payloads.

## Framing

Use big-endian unsigned integers. The 32-byte header is type u8 at 0, version
u8 at 1, flags u16 at 2, sequence u32 at 4, file ID u64 at 8, chunk index
u64 at 16 and absolute offset u64 at 24. Version is 1. Flags are zero in v1.
Sequence increases per direction; reconnect resets sequence with the channel.
Reject overflow or unsafe conversion to JavaScript numbers. File IDs use
BigInt and decimal strings on the wire. File-scoped messages must name a
manifest file. Session-scoped messages use zero for file ID, index and offset.

For type 0x01, append payload length u32 at 32, CRC-32C u32 at 36,
12-byte nonce at 40 and 16-byte tag at 52. v1 sets CRC, nonce and tag to
zero. The payload starts at 68. Its length must equal the manifest's expected
chunk length and offset, including the final short chunk. Maximum logical
frame size is 4 MiB + 68 bytes.

All other types have a u32 JSON byte length at 32 and strict UTF-8 JSON at
36. Reject invalid UTF-8, invalid JSON and non-object payloads. Bound manifest
and resume-control payloads to 256 KiB, ACK to 4 KiB and other control payloads
to 4 KiB. Limit manifests to 1,000 files and names to 255 UTF-8 bytes as
initial resource guards. These limits are implementation safeguards and must
be reflected in manifest rejection before transfer.

| Type | Payload | Scope |
|---|---|---|
| 0x01 | raw chunk | file |
| 0x02 | `{received:[[start,end]],missing:[index]}` | file |
| 0x03 / 0x04 | `{}` ping / pong | session |
| 0x05 | PRD manifest object | session |
| 0x06 | `{}` accepted | session |
| 0x07 | `{sha256:"…"}` | file |
| 0x08 | `{}` verified | file |
| 0x09 / 0x0A | Phase 005 resume offer / accept | session |
| 0x0B | `{reason:"invalid_manifest"|"insufficient_storage"}` | session |
| 0x0C | `{}` hash mismatch | file |

## Transport and flow

Set binaryType to arraybuffer. Fragment each frame into messages no larger
than min(16 KiB, negotiated positive SCTP maxMessageSize). If SCTP advertises
an unbounded limit use 16 KiB. Fail safely if no usable limit can be determined.
This conservative default respects [RFC 8831](https://www.rfc-editor.org/rfc/rfc8831.html)
message interleaving guidance and keeps PRD logical chunks intact. The F2 probe
measures actual delivery, not just successful calls to send().

Queue at most one logical frame's payload at a time. Pause sends when
bufferedAmount exceeds the configured high watermark, wake on
bufferedamountlow, close, cancellation or bounded timeout. Never retain the
entire send window in memory. Retain indices and reread File.slice for retry.
Require contiguous frame parsing and ordered processing even when output
writes are asynchronous.

ACK ranges are inclusive, sorted, unique, within the manifest, and represent
accepted chunks. Missing indices must not overlap received ranges. Split
ACKs to fit the byte limit. The initial window is 32 logical chunks,
configurable 4–256, with 32 as the initial in-flight cap. Increase at most
+2 per clean measured RTT up to the configured cap, halve on NACK to a
minimum of 4. Explicit missing indices or bounded ACK timeout trigger a
reread and retransmit at the original offset. Deduplicate writes and reject
conflicting duplicates. The receiver may acknowledge buffered work for flow
control; only Phase 005 committed ranges survive refresh.

## Trust and lifecycle

The caller supplies a current bilaterally verified channel and negotiated
size from the Phase 003 controller. No manifest or file bytes may be sent
before this gate. Manifest acceptance enables the signaling transfer gate.
Each file's done digest must match the manifest and the actual streamed
output digest. Report share completion only after every file verifies.
Close/cancel/mismatch disposes resources and never claims success.

[Codec vectors](vectors.json) contain synthetic logical frames with exact
bytes. Codec tests should compare the bytes and then repeat decoding with
every possible split position. State validation is separate from decoding.
The three-byte chunk is a codec vector and requires a manifest that permits
that final chunk length.
