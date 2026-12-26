# Changelog

Notable changes, in the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) style. Nothing has been released. Version 0.2.0 is a source-only milestone tag, not a release. See [RELEASING.md](RELEASING.md).

## [Unreleased]

## [0.2.0] - 2026-12-26

### Added

- Contribution, version control and release process documents, a documentation index and a pull request template

### Changed

- READMEs and project guidance describe RavenGate in place of framework boilerplate
- Plans and decision records note that Phase 002 is merged
- Requirements 1.2.0 records that the service steps back once browsers connect directly (FR-SIG-014 to 016)
- The backend package metadata states the Apache 2.0 licence, not MIT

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
