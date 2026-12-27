# Releasing

**Status: proposed on 2026-12-26. The owner has not yet agreed the version scheme.**

The [private beta](BETA.md) is installable locally. The first numbered release still requires the [release checks](#what-blocks-a-first-release).

A **release** is a numbered, tagged package that someone could install. **Deployment** puts it on a host, and needs its own approval.

## Version numbers

[Semantic Versioning](https://semver.org/), as tags of the form `vX.Y.Z`.

| Version | Meaning |
|---|---|
| `0.Y.Z` | Before the v1.0 release gate. Anything may change. `Y` goes up when a phase is accepted, `Z` for fixes. |
| `1.0.0-rc.N` | Release candidates from Phases 004 and 005 ([milestones](Devdocs/SPRINT-PLAN.md#milestone-summary)) |
| `1.0.0` | The [v1.0 release gate](Devdocs/SPRINT-PLAN.md#v10-release-gate-between-sprint-9-and-sprint-10) is passed |
| `1.5.0` | Phases 006–008 are complete: app-layer encryption, the remaining interface work and release readiness |

- The **tag** is the version of the product. The `version` in `frontend/package.json` is not used.
- The **signaling protocol** has its own number in [signaling-protocol.json](shared/signaling-protocol.json). It changes only when messages stop being compatible.
- The **constitution** and requirements documents keep their own numbers.

## Steps

```mermaid
flowchart LR
    A[Gate met] --> B[Changelog PR] --> C[Checks on main] --> D[Tag] --> E[GitHub release]
    E -. separate approval .-> F[Deploy]
```

1. **Confirm the gate.** The phase or release gate is met and the owner's acceptance is recorded. List anything still open.
2. **Prepare the changelog** in a pull request: move *Unreleased* entries to `## [X.Y.Z] - YYYY-MM-DD`.
3. **Check the merged commit** on a clean, up-to-date `main`:
   ```bash
   git switch main && git pull --ff-only && git status --short
   scripts/ci-local.sh
   scripts/acceptance-local.sh up && scripts/acceptance-local.sh test all
   scripts/acceptance-local.sh test operations
   scripts/acceptance-local.sh down
   ```
   `test all` does not include the log-privacy and restart checks, which is why `test operations` is also run. For a change to capacity or timing, also run `soak` and `load`.
4. **Record the package digest** and rehearse its recovery:
   ```bash
   shasum -a 256 .artifacts/local-ci/ravengate-local-ci.tar.gz
   scripts/rehearse-local-package.sh .artifacts/local-ci/ravengate-local-ci.tar.gz
   ```
5. **Tag** that commit: `git tag -a vX.Y.Z -m "RavenGate X.Y.Z"`, then `git push origin vX.Y.Z`.
6. **Publish** a GitHub release with the changelog section, the digest and the open items. Mark every `0.Y.Z` release as a pre-release.

Never move or reuse a tag. Fix a bad release with a new patch version.

## Deployment and rollback

Deployment is not approved. Before it, meet the [conditions before deployment or real data](Devdocs/Phase002/reviews.md#conditions-before-deployment-or-real-data). Keep the previous good package, check `/up` and `php artisan signal:check` after the change, and restore the previous package if either fails ([ADR 012](Devdocs/adr/012-delivery.md)). Database rollback has only been rehearsed locally.

## What blocks a first release

| Gap | Detail |
|---|---|
| Live host qualification | Repeat installation, route, capacity, logging, backup and restore checks on the selected host |
| Production sign-in | Verify a real managed issuer, mail delivery, Apple, Google and denial for unselected addresses |
| Real-world trial | Complete the device, operating system, native folder access, separate-network and user verification checks in the [beta record](Devdocs/Beta/README.md) |
| Approval | Confirm the production policy, release gate, selected package digest and version scheme |

The private beta archive now includes production PHP dependencies, the correct migration tree and static frontend. Run `python3 scripts/test-host-install.py .artifacts/local-ci/ravengate-local-ci.tar.gz` against its disposable MariaDB. See [the installer rehearsal](Devdocs/Beta/packaging.md). Local results cannot establish live acceptance.

### Source-only milestone tags

The owner may choose to tag an accepted phase before these are fixed, for example `v0.2.0` for Phase 002. A milestone tag is **not a release**: follow steps 1–3 and 5, with no package and no GitHub release. No tag exists today.
