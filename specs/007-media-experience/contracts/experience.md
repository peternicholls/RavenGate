# Media experience contract

## Controls

- Expose sender cap choices 10, 25, 50, 100 Mbps and unlimited. Use decimal Mbps and enforce both pacing and the bounded window. Updating a cap cannot change integrity or trust state.
- Show one progress indicator per file with bytes sent or received and verification state. A verified file is distinct from whole-manifest completion.
- Estimate remaining time from bytes transferred over the last 30 seconds. Show an unavailable state when no reliable sample exists.
- Battery pause is opt-in when supported. A pause stops new chunks, drains bounded in-flight work and can be resumed explicitly. Permission/API errors leave manual transfer usable.

## Diagnostics

States distinguish waiting, comparing, transferring, reconnecting, resynchronising, verifying, complete, rejected and failed. Display safe actionable messages. A retry establishes fresh trust as required by the recovery contract. An incomplete or corrupt file cannot appear complete.

The downloaded JSON uses a versioned schema with relative timestamps, event category, file index, counts and timing. The [local log](../../../frontend/src/lib/transfer/log.ts) groups up to 128 consecutive acknowledgements for one file. It keeps at most 2,000 entries, retains the start and reports omitted entries. It excludes names, addresses, codes, identity, signaling bodies, hashes, keys and plaintext. No automatic upload. Review any future aggregate telemetry for data minimisation, retention and consent before enabling it.

## Gate regression

The v1 network check, no relay disclosure, failure actions, browser support warnings and Tailnet guidance are already committed at the v1 gate. Recheck the exact PRD disclosure for both parties and show it before use. Tailnet never changes ICE policy or filters candidates. Do not represent a successful STUN probe as proof of end-to-end reachability.
