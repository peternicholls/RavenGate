# RavenGate

RavenGate is a browser-native, **direct peer-to-peer** file and folder transfer tool designed for large media workflows (rushes, raw dumps, multi-GB exports).

It is built around **explicit trust gates** (identity → approval → SAS verification) and **integrity verification**, with file bytes flowing **only between sender and receiver**, never through our servers.

**Key principles**
- **Direct only (no TURN):** if a direct WebRTC path cannot be established, the transfer does not proceed.
- **Trust before bytes:** authenticated users, sender approval and a Short Authentication String (SAS) check.
- **Integrity first:** whole-file SHA-256 verification (app-layer encryption is planned for v1.5).

## Status

**Early build. RavenGate cannot transfer files yet, and nothing is released or deployed.**

| Phase | Scope | State |
|---|---|---|
| [001](Devdocs/SprintPhases/001-full-scope-research-and-program-definition.md) | Research and programme definition | Handed over for local development |
| [002](Devdocs/SprintPhases/002-platform-foundations-and-signaling-control-plane.md) | Signaling service and browser client | Accepted for local development, one task open (T090) |
| [003](Devdocs/SprintPhases/003-identity-approval-gate-and-share-lifecycle.md) | Sign-in, approval and share lifecycle | **Next**, not started |
| [004](Devdocs/SprintPhases/004-direct-webrtc-data-plane-mvp.md) | Direct WebRTC file transfer | Not started |
| [005](Devdocs/SprintPhases/005-resumability-storage-and-reliability-hardening.md) | Resume and reliability, then the **v1.0 release gate** | Not started |
| [006](Devdocs/SprintPhases/006-security-hardening-app-layer-e2ee-v1-5.md) | App-layer encryption (v1.5) | Not started |
| [007](Devdocs/SprintPhases/007-ux-diagnostics-and-browser-support-execution.md) | Interface, diagnostics and browser support (failure help, browser support and Tailnet Mode are due at v1.0) | Not started |
| [008](Devdocs/SprintPhases/008-sveltekit-addon-release-readiness-and-operational-handover.md) | SvelteKit add-on and release readiness | Not started |

What works today: two synthetic test users can set up a share and exchange setup messages through the service, on one computer. Real sign-in, real peer connections and file transfer do not exist yet.

## Stack

- **Frontend:** SvelteKit and TypeScript
- **Backend (control plane):** Laravel (PHP), signaling over server-sent events with a long-poll fallback
- **Data plane (planned):** WebRTC data channels, direct between browsers

## Try it locally

You need Docker, Node with npm, PHP 8.3 or later, Composer, Python 3 and [ripgrep](https://github.com/BurntSushi/ripgrep).

```bash
scripts/ci-local.sh                        # install from lockfiles, test and build
scripts/acceptance-local.sh up             # start the local signaling environment
scripts/acceptance-local.sh principals     # links to the test page
scripts/acceptance-local.sh down           # stop and remove it
```

The [quickstart](specs/002-signaling-control-plane/quickstart.md) covers browser, load and long-running tests.

## Where to read

| For | Start at |
|---|---|
| All documents | [Devdocs](Devdocs/README.md) |
| Working on the code | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Versions and releases | [RELEASING.md](RELEASING.md) and [CHANGELOG.md](CHANGELOG.md) |
| Project rules | [Constitution](.specify/memory/constitution.md) |

## Why “RavenGate”?

In *Game of Thrones*, ravens are the trusted way to send messages from one place to another: direct, deliberate and relied upon when it matters. That is the feeling we want: a **message that arrives intact**, to the **right recipient**, without detours.

The “Gate” part reflects how RavenGate works: transfers do not start until you pass the **trust gates** (identity → approval → SAS verification). It is also a quiet nod to early naming ideas, *Arc* (a clean path between two points) and *Skein* (a strong thread joining endpoints). RavenGate is that same idea with a clearer story: a **trusted courier** and a **controlled handoff**.

## License

Apache License 2.0. See [`LICENSE`](LICENSE).
