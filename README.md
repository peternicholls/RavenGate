# RavenGate

**Transfer large files directly. Person to person.**

RavenGate sends projects, audio, video rushes, ZIP files and disc images straight to the person you approve, using just a browser. Both people sign in. A link lets someone ask to connect. You check their verified address and compare a short code independently by email. The recipient accepts the files and their device checks every file against the original.

RavenGate doesn't host files or operate a file relay. WebRTC encrypts the connection in transit. A blocked path stops the transfer. Optional Tailnet Mode uses a network the participants control, which can route encrypted traffic through a Tailscale DERP relay. The [privacy page](frontend/src/routes/privacy/+page.svelte) explains what the service does record.

## Private beta

For the separate phone and remote computer trial see [Device access and Funnel controls](Devdocs/runbooks/device-trial.md). The host Mac has a [private access-card shortcut](scripts/Open%20RavenGate%20Access.command). Use synthetic accounts and test files on the shared hostname.

The [beta guide](BETA.md) covers the local trial and installation on a host. The [verification record](Devdocs/Beta/README.md) separates measured local results from the remaining live checks. No public deployment, release tag or real provider acceptance is implied.

| Work | Local status |
|---|---|
| [001 · Foundation](specs/001-plan-foundation/) and [002 · Signaling](specs/002-signaling-control-plane/) | Prior development baselines. Their historical evidence and outstanding owner decisions remain separate. |
| [003 · Identity, invitations and approval](specs/003-beta-launch/) | Working site, OpenID Connect, verified email, selected testers, explicit approval and bilateral comparison. The local Apple and Google brokers are simulations. |
| [004 · Direct transfer](specs/004-direct-transfer/) | Reliable data channel, bounded frames, per-file progress, speed control, checksums and receiver attestation. |
| [005 · Recovery](specs/005-durable-recovery/) | Reconnect, fresh comparison and checked local progress. Folder recovery needs a supported browser and permission. |
| [006 · Application encryption](specs/006-application-encryption/), [007 · Media experience](specs/007-media-experience/) and [008 · Add-on](specs/008-addon-handover/) | Planned after the v1 gate. The beta includes the v1 network, browser and Tailnet guidance. |

## Try it locally

Use Docker Compose, Node 26, npm, PHP 8.4.1 or newer in the 8.x series, Composer, Python 3.11 or newer, OpenSSL, rsync and desktop Chrome. Keep the test issuer and mail viewer on loopback. Use test files only.

```bash
scripts/ci-local.sh
scripts/beta-local.sh up
scripts/beta-local.sh verify
```

On a Mac, double-click [Open RavenGate.command](scripts/Open%20RavenGate.command) for separate synthetic sender and recipient windows. The [website](https://localhost:9443) uses a private development certificate. See the [runtime guide](Devdocs/runbooks/beta-runtime.md) for the test inbox, registration and supported browsers.

## Stack

The SvelteKit site is pre-rendered and served statically. Laravel brokers identity and connection setup using server-sent events and long polling. The authenticated file transfer runs between the two devices. The [technical guide](frontend/src/routes/technical/+page.svelte) explains how to inspect a live connection.

```bash
scripts/beta-local.sh down                # stop this beta, keeping its isolated data
scripts/acceptance-local.sh up            # separate signaling acceptance stack
scripts/acceptance-local.sh test all
scripts/acceptance-local.sh test operations
scripts/acceptance-local.sh down
```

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
