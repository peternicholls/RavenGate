# SCTP message size probe

Run from the repository root after installing the locked frontend dependencies
and Playwright Firefox. Chrome must be installed.

```sh
node experiments/feasibility/f2-transfer-size/probe.mjs
```

[Results](results-2026-12-26.json) show synthetic same-host delivery in each
direction for Chrome 159.0.8154.113 and Playwright Firefox 162.0.1, plus
Chrome–Chrome. Both mixed directions and Chrome–Chrome negotiated a 262,144-byte
maximum and acknowledged 16 KiB, 64 KiB and 64 KiB + 68 B. They rejected
1 MiB + 68 B and 4 MiB + 68 B with TypeError. Firefox–Firefox timed out
opening the channel with both peers reporting ICE failed despite four local
and four remote candidates each, and remains unverified. The probe uses separate pages and
local host candidates, no STUN or TURN, and all-zero bytes. It records no
addresses or SDP. It checks receipt with an ACK for each size.

This does not cover Edge, Safari, latest-two version coverage, physical LAN,
WAN, sustained throughput, memory or real files. The product plan uses 16 KiB
physical pieces and the PRD's original logical frames. Test actual frames and
multi-file completion before accepting Phase 004. See the
[wire contract](../../../specs/004-direct-transfer/contracts/wire.md).
