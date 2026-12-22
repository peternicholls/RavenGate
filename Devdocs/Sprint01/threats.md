# Sprint 1 threat inventory (working version)

Task: T028 · Phase 4 · Owner: Project owner  
Basis: PRD §§3–4.4/10/Appendices A–B, Constitution 1.2.0 and F4 tabletop. This is a design inventory; controls are not runtime-tested.

## Assets, actors and boundaries

| ID | Asset | Trust boundary / permitted data |
|---|---|---|
| A01 | Share code and lifecycle state | Receiver/browser ↔ authenticated control plane; store code hash and state only. |
| A02 | OIDC issuer/subject claims and participant roles | Issuer → control plane; minimal stable identity and required display claim. |
| A03 | Approval and pending request | Sender UI → control plane → receiver/session; owner and participant role decide. |
| A04 | SAS confirmations and failure counter | Peer UI ↔ control plane; confirmations bound to active share/session; no keys or fingerprints logged. |
| A05 | Signaling messages and replay cursor | Browser ↔ control plane ↔ other browser; SDP/ICE only, bounded/authorized, no file bytes. |
| A06 | File bytes, plaintext and decryption keys | Sender browser ↔ receiver browser over direct DTLS data channel; never cross into server/storage/logs. |
| A07 | Manifest, file verification and completion attestation | Peer-local verification; approved receiver’s final attestation crosses into control plane. Server cannot observe file content. |
| A08 | Resume metadata and committed ranges | Receiver local storage ↔ peer signalling; metadata only server-side; byte output stays local. |
| A09 | Audit, run evidence and telemetry | Application/worker → redacted records; exclude identities beyond allowed subject handling, IPs, secrets and content. |
| A10 | Availability and worker capacity | External network, PHP workers, database and event journal; denial must fail safely and recover where policy permits. |

Actors: sender, approved receiver, unapproved/expired receiver, authenticated wrong-share participant, unauthenticated caller, OIDC issuer, control-plane process/operator and network intermediary. No RavenGate relay actor is permitted.

## Threat scenarios and controls

| Threat | Scenario | Expected control / denial | Control IDs | Residual |
|---|---|---|---|---|
| T01 Interception/modification | Signaling is altered or delivered to the wrong share/participant. | HTTPS/WSS, authenticated subject/share authorization, SAS bound to DTLS fingerprints, fail closed on mismatch. | CT-001, CT-002, CT-004 | Malicious endpoint or compromised browser remains outside server detection. |
| T02 Share-token misuse | Guessed, copied, expired or retired code used to join. | Join throttles; authenticated membership; expiry/close terminal; one approved receiver; retired code rejected. | CT-002, CT-003 | Authorized receiver can disclose a valid join code. |
| T03 Replay/duplicate | Old approval, SAS failure or completion is replayed across attempts/transfers. | Share/actor-scoped event ID; state/version check; idempotency; stale/out-of-state denial. | CT-003, CT-005 | Exact replay expiry depends on H1/Phase 002 journal selection. |
| T04 Impersonation | Wrong subject requests, approves, unlocks or completes a share. | Verified OIDC subject, role-specific authorization and active-transfer binding. | CT-002, CT-005 | Provider account compromise is not solved by application state checks. |
| T05 Quota/worker denial | Join/SAS floods, long streams or repeated events exhaust worker/database capacity. | Rate limits, one stream/user/share, randomized stream cap, long-poll parity, worker budget and safe denial. | CT-006, CT-007 | Capacity thresholds depend on H1 and authorized host profile. |
| T06 Premature completion | One file, a failed hash, a wrong actor or a missing report is treated as complete. | Only approved receiver can attest the full accepted manifest; atomic current-state check; missing never implies success. | CT-005 | Server cannot independently prove receiver actually hashed file bytes. |
| T07 SAS brute force | Distinct mismatches continue without lock or duplicate peer reports inflate count. | Deduplicate one attempt; terminate immediately; lock on third distinct mismatch; silence does not count. | CT-004 | Usability and abuse thresholds still need U1 and runtime validation. |
| T08 State race/resurrection | Close/expiry races with approval, unlock, reconnect or join. | Transactional state/version; terminal expiry/close; no late transition reopens a share. | CT-003, CT-005 | Database isolation and race outcomes not runtime-tested. |
| T09 Evidence/log leakage | Tokens, IPs, claims, SDP, message bodies, file content or keys enter logs/reports. | Allowlist minimal audit fields; redaction check before publication; synthetic evidence only. | CT-008 | Operator mistakes remain possible; evidence publication check required. |
| T10 Resume corruption | Uncommitted, wrong-manifest or stale ranges are advertised after refresh. | Client commits before checkpoint; advertise only validated durable ranges; re-establish OIDC and SAS. | CT-009 | Browser/storage eviction and handle behavior require F3/browser evidence. |
| T11 Relay/persistence boundary breach | Server/TURN path receives bytes or app-layer key material. | No upload/relay endpoint, STUN only, data-channel-only file bytes, key isolation. | CT-010 | Tailnet DERP is user-controlled and disclosed under Constitution/PRD. |

## Coverage and status

The five required classes are mapped: interception (T01), token misuse (T02), replay (T03), impersonation (T04), and quota denial (T05). Each has an expected denial or safe outcome and a negative test in `controls.csv`. Current evidence is policy/tabletop only; implementation owners are the single project owner across named responsibility areas. T009–T015 and later phase tests remain required where marked.
