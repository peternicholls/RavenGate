# Feature specification · Invite-only RavenGate beta

**Feature branch** `003-beta-launch` · **Created** 2026-12-26 · **Status** Local development

**Input** The owner requested the outstanding PRD work through a working launch beta. Run locally now and provide an installable hosted package with managed OpenID Connect for verified email registration, Apple and Google. The public website is open to visitors. Access to transfers is for selected testers.

## User scenarios and testing

### User story 1 — Learn about the service and register (P1)

A visitor needs to understand where their files go, check compatibility and register or sign in before using the service. Access is the first prerequisite for either role.

**Independent test** Visit signed out, register an invited address, verify it in a separate inbox, sign out and sign back in. Repeat with an address outside the invitation list.

1. Given a visitor, when they open the site, they can reach help, privacy, connection checks and sign-in without an account.
2. Given an invited tester, when they finish verification, they see their confirmed address in the workspace. Every enabled sign-in option reaches the corresponding provider.
3. Given a cancelled, expired, unverified or uninvited sign-in, when the visitor tries to share, they get a useful explanation and no access.

### User story 2 — Choose the right recipient (P1)

A sender controls the invitation and sees who requested access. This prevents a forwarded invitation from starting a transfer.

**Independent test** Join from two other sessions. Reject one, approve the other and try reusing the invitation after closure.

1. Given a signed-in sender, when they create a share, they can copy a private invitation. A separate join code identifies the request, never the later comparison.
2. Given a receiver, when they open the invitation, they can sign in and request access. The sender sees their verified email.
3. Given pending requests, when one is approved, no other receiver can connect. Closing or replacing the share retires the original code.

### User story 3 — Compare the connection and complete a handoff (P1)

Two people confirm they have the same connection before a filename or byte is revealed. This is the principal safety property of the product.

**Independent test** Compare codes in two authenticated browsers, try one-sided confirmation and mismatch, then set up a new approved attempt and confirm both ways.

1. Given approval, when a direct connection is ready, the same Connect panel shows an eight-character short code and the other person's confirmed address. Each person compares by their own email.
2. Given one missing or negative confirmation, when either party tries to proceed, no manifest or file can flow. A mismatch ends that attempt.
3. Given a refreshed connection, when the users return, the previous approval can continue only with current identities and a fresh two-sided comparison.
4. Given a verified connection, the receiver can review and accept files. Completion requires all accepted files to pass integrity checks. See [004](../004-direct-transfer/spec.md) and [005](../005-durable-recovery/spec.md) for delivery and recovery.

### User story 4 — Operate a private beta (P2)

An operator needs a repeatable install, predictable cleanup and a way to check readiness before inviting testers.

**Independent test** Install the package in isolation, verify health and access restrictions, prune expired records, reject a damaged package and restore the previous one.

1. Given a fresh local install, email registration works without contacting a live inbox or using real credentials.
2. Given a fresh hosted install, the operator supplies the issuer, tester list and deployment secrets outside the package. Incomplete configuration grants no access.

### Edge cases

- A malformed or edited invitation, cross-account tab, stale comparison, replayed callback, or rejected join gives no access. A dropped tab must never take over silently.
- A share expires after 24 hours. Three distinct failed comparisons lock it. Silence cannot add a failure. Expiry or closure wins over an unlock.
- A blocked network stops with help. Tailnet guidance is optional and requires disclosure to both people before use. The service never falls back to a file relay.

## Requirements

### Functional requirements

- **FR-001** Make registration, verified email sign-in, Apple and Google available when configured. Restrict sharing to authorised, verified participants and end access on sign-out.
- **FR-002** Enforce role, membership and share ownership on each operation. Limit senders to ten live shares and fifty creations per hour. Retain existing join and signaling limits.
- **FR-003** Support explicit approval, refusal, replacement, manual closure, regeneration, lock and unlock. Every approval concerns one identified request.
- **FR-004** Keep comparison codes in the two browsers. Prevent any file information crossing before approval and two matching confirmations. Renew trust after interruption. Record failures once per attempt.
- **FR-005** Explain browser and network limitations before use. Offer actionable failure recovery, privacy information and support. Keep the site usable on narrow screens and with the keyboard.
- **FR-006** Allow only the approved receiver to report completion for the current accepted transfer. Repeats have no additional effect. Do not represent the receiver's report as a server-side check.
- **FR-007** Provide a locally runnable beta, separate hosted configuration, operator checks, expiry, deletion, rollback and a tester guide. Keep secrets and real identities out of distributed files and evidence.

### Key entities

- A tester has a verified address, an issuer-specific identity and a bounded sign-in session.
- A share has an owner, invitation, expiry, requests, at most one approved receiver and an attempt history.
- A connection attempt has a fresh comparison and one decision from each party. An accepted transfer is bound to that attempt.

## Success criteria

- **SC-001** Two independent invited accounts can register, verify email and return. All tested invalid, unverified and uninvited cases are denied. Apple and Google each require a separate live provider result before advertising availability.
- **SC-002** No accepted file bytes or filenames in any negative trust case. One failed comparison is counted once across duplicate reports. Three distinct failures lock the share.
- **SC-003** Two browsers can compare the same short code, complete a verified multi-file handoff and reject reuse of its closed invitation. The receiver's files match the originals byte for byte.
- **SC-004** The public site and workspace fit a 360-pixel screen. Every public navigation target works. A blocked connection gives a working route to assistance.
- **SC-005** A clean local installation starts, passes health and retention checks and operates with no external account. The installable package passes integrity and restoration rehearsals.

## Assumptions

The target is a private testing build of the initial direct-transfer release. The [sprint plan](../../Devdocs/SPRINT-PLAN.md) schedules additional application-layer encryption and distributable add-on work after the v1 gate. This build uses synthetic accounts on loopback. Real participants, live provider tests, domain configuration and release approval are separate from local verification.
