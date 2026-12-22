# ADR 010 — Browser message-size framing (stage-scoped hold)

Status: **Local-pair limit observed; production size decision held.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/F2.md`.

## Current pair

Chrome 159.0.8154.108 ↔ Safari 27.3.1 on one Mac with same-host signalling and a local ICE path.

- 64 KiB synthetic message received and acknowledged both ways.
- Chrome→Safari rejected 1 MiB and 4 MiB + 68 bytes locally with `max-message-size` errors.
- Safari→Chrome returned from `send()` for 1 MiB but no ACK was observed before the reverse probe timed out. 4 MiB + 68 bytes was not completed in that direction.
- The fixture did not persist the negotiated `pc.sctp.maxMessageSize` from both peers.

## Decision

For this pair, **64 KiB is the only message size demonstrated in both directions**. Hold any general default or protocol change: do not infer support for 1 MiB, 4 MiB + 68 bytes or other browser pairs from this incomplete probe. The current 1 MiB default remains unverified for this pair; treat it as unsupported here until F2 completes or the product changes the common frame size.

## Owner decision · 2026-12-22

Use 64 KiB provisionally as the complete test message ceiling including framing overhead. Respect smaller negotiated limits. Production sizing remains held.

## S7 follow-up

Complete a stable two-direction F2 matrix on the current pair, capture each peer’s advertised limit and ACK/timeout/error for 64 KiB, 1 MiB and 4 MiB + 68 bytes. Then repeat on supported production browser pairs. S7 must test actual framed messages, chunk selection, buffer limits and transfer completion at the chosen common size. A change to the PRD default requires a separate protocol decision and updated requirements/frames.
