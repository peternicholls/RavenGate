# ADR 011 — Privacy and retention inventory

Status: **Local beta defaults implemented. Production retention remains an owner decision.** See [the beta inventory](#reopened-for-the-local-beta--26-december-2026).

## Original planning inventory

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

## Reopened for the local beta · 26 December 2026

The owner selected local execution and an installable hosted package. The following defaults apply to this beta build. All tests use synthetic accounts and disposable contents. The earlier production deferral still applies to a live deployment, including provider accounts, delivery mailboxes and backups. No owner approval of these production values is implied.

| Data | Purpose and access | Expiry and deletion |
|---|---|---|
| Verified issuer, subject, email, authentication and expiry | Session authentication, accounts on the selected list only. Encrypted database session. Session handler omits IP and user-agent fields. | Access ends on logout or within 8 hours of authentication. The indexed `purge_at` deadline caps authenticated rows at the original eight-hour expiry, even after recent activity. Guests have a 15-minute inactivity limit. Expired rows are removed on the next 15-minute cleanup. Set the general session lifetime to 480 minutes or less. |
| Encrypted display claim, protected account key and share state | Show the sender a verified requester and show the recipient who sent an invitation. Enforce role, quota and ownership on each operation. | Share rows and dependants removed at the original 24-hour deadline, even after early closure. Remove unreferenced principal hashes after one hour without contact. |
| Setup journal and duplicate identifiers | Bounded delivery and reconnect for current participants. May contain network details. | No delivery beyond 10 minutes. Remove stale journal entries and ended-share messages. Duplicate identifiers expire on closure or expiry. |
| Join attempts and limits | Keyed references to a share and network address, plus rate counters. No raw addresses in those rows. | One-hour attempt window. Backoff state expires after 24 hours of inactivity. Expired cache entries are pruned. |
| Operations and security events | Timestamp, event, reason, method and optional keyed share reference. Counts available through the operator command. | Seven days. Disable request-body and query logging at the proxy. Check provider, host and backup logs separately. |
| Local recovery data | Same account, role, share and approval. File names, sizes, fingerprints, range metadata and local handles in the browser. | Maximum 24-hour reuse window. Clear on successful completion or cancellation, prune expired records on workspace use. Browser storage may remain physically present if that browser never returns. The service cannot remotely delete local files. |
| Actual contents and keys | Peer devices only. The user selects the local destination. | No RavenGate server copies. A recipient owns their saved copy. A failed or interrupted write can leave local partial files. |

The operator schedules `php artisan beta:prune` every 15 minutes. This includes the original signaling cleanup. Logical expiry precedes physical deletion by up to one successful schedule interval. Verify the command exits successfully, check the age of the oldest retained rows and investigate missed runs. The application tests in [BetaPruneTest](../../backend/tests/Feature/Signaling/BetaPruneTest.php) cover the boundary, shared participants and repeated cleanup. The [installer smoke](../../scripts/test-host-install.py) exercises event retention in a fresh MariaDB instance. The local identity realm and captured mailbox are isolated Docker volumes. Stopping the service preserves them. The reset described in the [runtime guide](../runbooks/beta-runtime.md) explicitly destroys the synthetic volumes.

### Before real users

The owner and host operator must confirm the maxima above or revise them, choose account and mail deletion procedures at the actual issuer, and identify the person responsible for deletion requests. Proposed beta policy is no backup of the short-lived control-plane dataset beyond an encrypted pre-migration recovery copy with a seven-day expiry. No such backup policy is configured by this repository. Confirm host snapshots and restore access, delete expired copies, verify removal and reapply expiry before serving a restored database. Do not enable real-data processing until these settings, the privacy notice and host operations agree.
