# Phase 004 local evidence

**Date** 2026-12-26. Scope is local development and synthetic data.

## Automated checks

- `npm run test:unit -- --run tests/transfer` covers PRD byte vectors,
  every split position, malformed headers, bounds, UTF-8, safe filenames,
  path collisions, manifest size, sparse ranges, multi-file and empty
  transfers, corruption, explicit acceptance and rejection, throttled pause
  and duplicate completion.
- `npm run check` passes with zero diagnostics.
- [Browser transfer results](../../experiments/feasibility/transfer-browser/results-2026-12-26.json)
  cover Chrome–Chrome and Chrome–Firefox in both directions on one host.
  Each transferred an empty file, 8 MiB + 37 B and a 3-byte file. Downloaded
  output matched independent Node/OpenSSL SHA-256. The receiver accepted the
  manifest before any file bytes and reported completion once.
- [SCTP probe](../../experiments/feasibility/f2-transfer-size/README.md)
  records message-size limits and the Firefox–Firefox ICE failure.
- [Hash verification](../../experiments/feasibility/streaming-hash/NOBLE-VERIFICATION.md)
  records the pinned library source and worker checks.
- The [authenticated scale trial](../../frontend/beta/large.spec.ts) used two
  isolated Chrome 159 profiles on the local beta. A [2,049 MiB + 37 B handoff](../../Devdocs/Beta/evidence/transfer-2g.json)
  and two 4,097 MiB + 37 B handoffs passed. The [first run](../../Devdocs/Beta/evidence/transfer-4g.json)
  and [progress recheck](../../Devdocs/Beta/evidence/transfer-4g-progress.json)
  used the same independently fingerprinted test data. Elapsed time from
  **Send files** to confirmation was 361.554 and 318.361 seconds respectively.
  Both observed DTLS and host candidates. The biggest observed HTTP request
  body from source selection to confirmation was 177 bytes. The test saw no
  filename or whole-file hash in the request URLs or bodies. It checks the
  selected test run, not every installation or lower-level network hop.
- The [worker-only check](../../experiments/feasibility/streaming-hash/beta-scale.mjs)
  read [100 GiB + 37 B](../../Devdocs/Beta/evidence/hash-100g.json) in
  25,601 slices. The independent OpenSSL result matched. Of 24,384 browser
  responsiveness samples the 95th percentile was 1 ms and the maximum 2 ms.
  This measured local hashing only.

An [authenticated folder test](../../frontend/beta/project.spec.ts) at the 1,000-file limit used small, uniquely identified test files. Every relative name and SHA-256 value in the locally generated ZIP matched the source. See the [result](../../Devdocs/Beta/evidence/project-1000.json). The [two-device simulation](../../Devdocs/Beta/lan-trial-evidence.md) separately exercised browsers in different network namespaces.

## Scope limits

The browser transfer fixture provides a verified-channel substitute.
Authenticated product flows are covered separately by the Phase 003 and
application integration tests. See [the beta record](../../Devdocs/Beta/README.md)
for the separate Chrome and Edge trials. Same-host tests do not establish physical LAN
or WAN success, the complete browser matrix or Safari support. Local tests do not
establish 100 GiB performance. The [large test](../../experiments/feasibility/transfer-browser/large.mjs)
uses synthetic data and disposable OPFS output to avoid retaining a large
file in memory. Its result is recorded separately.

The v1 wire has no app-layer encryption. WebRTC DTLS protects transport and
the receiving browser checks whole-file SHA-256. Phase 006 owns v1.5 E2EE.
