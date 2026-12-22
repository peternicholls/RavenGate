# ADR 004 — Bounded-memory whole-file SHA-256 in a worker

Status: **Prototype decision recorded; production integration pending.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/F1.md`, `experiments/feasibility/streaming-hash/`.

## Context

Large transfers are the product goal. Native Web Crypto `SubtleCrypto.digest()` cannot stream input and requires the full 1 GiB buffer, exceeding the 128 MiB F1 working-memory target before overhead. A Worker preserves UI responsiveness but cannot remove that input allocation.

## Decision

Use pinned `@noble/hashes` 2.5.1 `sha256.create().update(chunk).digest()` in a dedicated worker for whole-file SHA-256. Read `File.slice()` in 4 MiB chunks, update incrementally, and yield between updates. Terminate the worker on cancellation. Do not persist library hash state; after refresh, re-read durable receiver output and recompute. Do not use this package for ECDH, HKDF, AES-GCM, nonce generation or protocol authentication; those remain WebCrypto.

This is a third-party streaming implementation, not RavenGate-authored or forked crypto. It is an explicit narrow exception under Constitution 1.3.0.

## Experiment

- Deterministic 64 MiB and 1 GiB streams produced the same digest as a separate Node/OpenSSL stream and passed empty/`abc` known-answer vectors.
- With `@noble/hashes` in a Chrome 159 worker, 1 GiB local file slices took 3.939 s; UI probe p95 was 0.77 ms.
- A Node worker process RSS sample increased about 3.5 MB during the 1 GiB stream with a 4 MiB input chunk (hash-wasm increased about 23.9 MB). Browser `performance.measureUserAgentSpecificMemory()` was inconsistent and undercounted the known worker buffer on the Noble run; use the Node RSS as a prototype measurement, not a cross-browser memory guarantee. A 100 GiB projection retains a 4 MiB file-slice buffer plus fixed hash state; no 100 GiB run was performed.
- A Node worker termination request after 128 MiB returned in 0.60 ms with no completion message. This checks the cancellation mechanism, not full app UI wiring.

Comparison: `hash-wasm` 4.13.0 also streamed and passed the same large digest; Chrome worker time was 4.11 s, and Node worker RSS increased about 23.9 MB. The selected noble candidate was slightly faster and had lower RSS in this one-worker profile. These are prototype results, not production performance claims.

## Security and maintenance

The package is pinned exactly and has no runtime dependencies. Its current 2.5.1 release includes differential/property tests, but the independently audited version identified in its published documentation is 1.0.0 (2022), not 2.5.1. The owner records this assurance limit. Before product integration and on every upgrade, check the package/source and lockfile, run standard SHA-256 known-answer vectors, cross-check streamed outputs against Node/OpenSSL and native Web Crypto for small inputs, test block/chunk boundaries and mismatches, and verify cancellation and memory in supported browsers. No dependency auto-upgrade.

## Consequences

The worker now hashes inputs larger than memory using bounded slices. One-shot Web Crypto remains available for small inputs if useful, but the product path must be interoperable and return the same standard whole-file SHA-256. Later code must not retain completed chunks, exceed the 4 MiB read buffer, or change the on-wire digest format. F1 does not prove 100 GiB end-to-end behavior; it projects steady-state memory and tests 1 GiB.
