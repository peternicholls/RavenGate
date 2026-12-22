# ADR 005 — Client recovery metadata and safe discard

Status: **Proposed; metadata probe only, output recovery unproven.**  
Owner: Project owner · Evidence: `Devdocs/Sprint01/evidence/F3.md`, PRD §8.2, Constitution 1.2.0 Principle V.

## Recovery key and checkpoint proposal

Key metadata by authenticated share/transfer identity, manifest digest, file ID, output identity and schema version. Persist the manifest, SHA-256, storage capability and sparse received-range map in IndexedDB. Persist file bytes only to the user-selected File System Access output where available. An acknowledged range is checkpointed only after the corresponding write is durable and the output identity is still valid. Keep one writer per transfer; a second tab must acquire/renew the exclusive writer lease or fail closed.

On restore, re-establish OIDC, verify share/manifest/output identity, re-open and validate the output handle, check quota and repeat SAS against the new DTLS fingerprints before any bytes flow. Discard stale metadata if schema or manifest differs. If an output handle is revoked/missing, metadata is inconsistent, or durability cannot be proven, do not advertise ranges; restart from zero with a clear explanation. If IndexedDB is unavailable, degrade to within-session recovery. Never store file bytes in IndexedDB.

## Evidence and limitation

A local Chromium metadata record survived reload. This does not prove file output durability, handle persistence, checkpoint ordering or reconnection behavior. F3 interruption and browser-tier tests remain required before Phase 005 implementation acceptance. Do not use the observed 10 GiB browser quota as a product guarantee.
