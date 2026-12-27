# Changelog

Notable changes, in the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) style. No version has been tagged or released. See [RELEASING.md](RELEASING.md).

## [Unreleased]

### Added

- Invite-only local beta with a public website, email verification, Apple and Google test brokers, and managed sign-in templates
- Direct file and folder transfer with verified access, connection checks, integrity checks, progress, bandwidth control and local recovery
- User guidance for large projects, privacy verification, interruptions and restarts
- [Hosted installation package](Devdocs/Beta/packaging.md) with production dependencies, static pages, host checks, cleanup and rollback rehearsal
- [Remaining phase plans](Devdocs/Beta/README.md) and separate local evidence
- Contribution, version control and release process documents, a documentation index and a pull request template

### Changed

- READMEs and project guidance describe RavenGate in place of framework boilerplate
- Plans and decision records note that Phase 002 is merged

### Phase 002: signaling control plane (merged 2026-12-26, [#6](https://github.com/peternicholls/RavenGate/pull/6))

Accepted for continued local development only.

#### Added

- Signaling service: shares, join codes, approval, and delivery by stream or long-poll
- Browser client with retries, recovery, tab coordination and a polling fallback
- Stepping back: connections to the service close once two browsers are connected directly
- Limits on connections, joins and messages, with redacted logs
- `signal:health`, `signal:check`, `signal:prune` and a test-only `signal:test-transfer` command
- Operator runbook, local acceptance environment and load tests

#### Fixed

Found by [independent review](Devdocs/Phase002/independent-review.md) before merging:

- Approval could hang while the offer was being sent
- Following tabs could apply messages out of order
- A page was not told that another browser had taken over
- The overload recovery check could pass without counting unanswered requests

Found while checking those fixes:

- A failed offer in a tab that had lost the connection could end the share

#### Known gaps

- The owner's capacity calculation is not recorded (T090)
- Setup messages can be slow during an overload
- Four medium [security findings](Devdocs/Phase002/evidence/security.md) are open before deployment

### Phase 001: foundation (merged 2026-12-22, [#4](https://github.com/peternicholls/RavenGate/pull/4))

#### Added

- Requirements trace, threat model, risk register and architecture decision records
- SvelteKit and Laravel shells, feasibility experiments and local checks
