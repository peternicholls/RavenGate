# ADR 011 — Privacy and retention inventory

Status: **Production retention policy deferred by owner for this stage.**

| Data class | Purpose and minimum fields | Access | Retention/deletion | Evidence status |
|---|---|---|---|---|
| Synthetic study records | Experiment ID, revision, environment, synthetic input, result counts, exceptions and disposition | Project owner | Unlimited by owner decision; no deletion event; backups indefinite | No personal or production data permitted. |
| Share lifecycle metadata | Share ID/code hash, owner/participant subject, state, expiry and transfer ID | Authorized control-plane paths | Retain only through lifecycle and abuse need; exact production maximum and deletion job remain to be set before collection | Design only; no schema/deployed store. |
| Audit events | Event type, timestamp, share-ID hash | Owner-authorized operations | Minimal fields; exact production retention and backup expiry remain to be set | No file content, IPs, tokens, message bodies or personal claims. |
| Signaling journal | Event ID/cursor and protocol message needed for delivery | Authorized share participants/control plane | Bounded replay window; expiry must be selected with host profile | H1 and Phase 002 decision pending. |
| Transfer bytes, plaintext and crypto keys | Peer transfer only | Sender/receiver browsers | Never stored server-side or in evidence | Prohibited server collection. |
| OIDC claims | Authentication and participant authorization | Control plane for active session/share | Minimize to stable issuer/subject and required display claim; production retention/deletion decision required before OIDC implementation | Issuer remains deferred. |

## Owner deferral and carry-forward

Synthetic evidence remains anonymous and unlimited under the existing owner decision. The owner defers production retention/deletion values at this stage. No real-data collection, production audit store or OIDC claim persistence is authorized until these values are set. Before OIDC or production collection, choose and document maximum retention, deletion trigger, backup expiry, deletion verification and executor for each stored class. Reopen this ADR before Phase 003 identity work.
