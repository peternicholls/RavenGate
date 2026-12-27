# Documentation index

## Current

| Document | What it is |
|---|---|
| [Try the beta](../BETA.md) | Launch the local two-person trial or install a package |
| [Beta verification](Beta/README.md) | Tests, scope and open deployment conditions |
| [Browser matrix](Beta/browser-matrix.md) | Versions, native folder access and interruption behaviour |
| [Service checks](Beta/service-checks.md) | Delivery times, overload and restart results |
| [Checklist review](Beta/checklist-review.md) | Local evidence and qualifications for all 64 owner checklist items |
| [Coverage](Beta/coverage.md) | All 195 requirements and release boundaries |
| [Host and identity setup](runbooks/beta-runtime.md) | Local stack, hosted proxy, cleanup and rollback |
| [Managed sign-in](../deploy/identity-managed/README.md) | Hosted email verification, Apple and Google configuration |
| [Packaging](Beta/packaging.md) | Build, verify, install and rehearse recovery |
| [PRD.md](PRD.md) | Product requirements |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Traceable requirements by phase |
| [SPRINT-PLAN.md](SPRINT-PLAN.md) | Sprints, gates and their state |
| [SprintPhases](SprintPhases/README.md) | The eight phases |
| [Constitution](../.specify/memory/constitution.md) | Project rules, which override other documents |
| [adr](adr/) | Architecture decisions. Each states its own status. |
| [Signaling runbook](runbooks/signaling.md) | For the operator |
| [Integration guide](Phase002/integration.md) | Original Phase 002 integration boundary. The [beta contracts](../specs/003-beta-launch/contracts/) supply the added identity and lifecycle rules. |
| [Diagrams](Phase002/diagrams.md) | How signaling works |
| [Contracts](../specs/002-signaling-control-plane/contracts/) | HTTP, message and principal contracts |
| [Requirements checklist](checklists/requirements.md) | Review of requirement quality |
| [CONTRIBUTING](../CONTRIBUTING.md), [RELEASING](../RELEASING.md), [CHANGELOG](../CHANGELOG.md) | How changes and releases work |

## Records

These describe a particular date. Do not rewrite them.

| Record | What it holds |
|---|---|
| [Sprint01](Sprint01/) | Phase 001 evidence and decisions |
| [Phase 002 review](Phase002/reviews.md) | Acceptance, decisions, open items and deployment conditions |
| [Independent review](Phase002/independent-review.md) | Findings on commit `84fb928` |
| [Phase 002 evidence](Phase002/evidence/) | Test, capacity and security results |
| [Health view](Phase002/health-view.md) | The choice of operator health view |
| [specs](../specs/) | Specification, plan and tasks for each feature |

## Open owner decisions

- Confirm the selected host, provider, data lifetimes and operational ownership before admitting real users. See [ADR 011](adr/011-privacy.md).

- Record the capacity calculation (T090).
- The corrected Phase 001 package still [awaits a fresh decision](Sprint01/evidence/exit.md#decision-readiness).
- Agree the [version scheme](../RELEASING.md).
