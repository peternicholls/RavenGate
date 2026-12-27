# Pinned SHA-256 verification

The approved dependency is `@noble/hashes` 2.5.1. The experiment lockfile
contains its SHA-512 package integrity. On 2026-12-26 the registry tarball
was downloaded with npm pack and its SHA-512 matched that lockfile.
All 60 installed package files matched the tarball byte for byte. The
review inspected `sha2.js`, `_md.js`, their imports, package metadata and
license. The incremental implementation exposes update/digest with bounded
block state. This is source inspection and interoperability testing.
The published v1.0.0 audit does not cover 2.5.1.

```sh
node experiments/feasibility/streaming-hash/verify-noble.mjs
node experiments/feasibility/streaming-hash/browser-noble.mjs
```

The first check covers empty and abc known answers and 15 input lengths
around SHA-256 blocks and 4 MiB slice boundaries, with multiple update sizes,
against Node/OpenSSL. The browser experiment hashes synthetic 64 MiB and
1 GiB streams in a dedicated worker, compares each with Node/OpenSSL and
measures main-thread timer delay. It also requests cancellation at 128 MiB.
[Browser results](browser-results-2026-12-26.json) record versions and timings.
The synthetic stream reuses one 4 MiB buffer, so this does not measure full
File API or end-to-end transfer memory. See [F1](../../../Devdocs/Sprint01/evidence/F1.md)
for the earlier local-file prototype and limitations.
