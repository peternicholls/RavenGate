# Browser transfer checks

Run from the repository root after installing the locked frontend dependencies
and Playwright Firefox.

```sh
node experiments/feasibility/transfer-browser/probe.mjs
node experiments/feasibility/transfer-browser/large.mjs
```

Both scripts start a Vite server on a loopback port and use actual ordered
WebRTC data channels with synthetic files. Set `TRANSFER_TEST_PORT` to
choose another port. No file data travels to the application server.

[Small results](results-2026-12-26.json) cover Chrome–Chrome and both
Chrome–Firefox directions on one host. Each sends an empty file, a
multi-chunk file and a small file. Acceptance precedes bytes, all resulting
downloads match independently computed Node/OpenSSL SHA-256, and the receiver
reports completion once. These tests supply a verified-channel fixture and
exercise the transfer engine, while the authenticated application flow has
separate integration tests.

The large test uses an origin-private file output adapter and compares the
source manifest digest against a separately computed Node/OpenSSL digest.
It exercises a synthetic 1 GiB file on Chrome–Chrome. OPFS is disposable
browser storage for this experiment. User-selected output permission and
durable checkpoints are separate Phase 005 checks. Physical LAN, WAN, Edge,
Safari, Firefox–Firefox and latest-two version coverage remain open.
