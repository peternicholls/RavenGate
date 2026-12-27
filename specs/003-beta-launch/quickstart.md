# Beta validation

Use Docker Compose, Node/npm, PHP, Composer and Python 3. Use synthetic accounts and expendable data only.

1. Run `scripts/ci-local.sh`. Verify that the route inventory, type checks, tests, static build and package checks pass.
2. Run `scripts/beta-local.sh up` then `scripts/beta-local.sh status`. Open the printed site address in two independent browser profiles. Follow the [runtime guide](../../Devdocs/runbooks/beta-runtime.md) for the development certificate, test addresses and mail viewer.
3. Register and follow each verification email in its originating browser. Sign in again if prompted. Check that an unlisted address and a signed-out access attempt get no share access.
4. Create a share, copy its private invitation into the second profile, request access and reject the first request. Request again. Check both verified identities, approve and compare the short codes separately. Observe that confirming only one does not enable transfer.
5. Deliberately report a mismatch. The attempt must stop. Rejoin, approve and compare anew. Verify a successful direct transfer with a small text file, an empty file and a multi-chunk file. Compare source and received checksums locally.
6. Follow the [recovery plan](../005-durable-recovery/plan.md) to interrupt and resume a transfer. Confirm the fresh comparison. Verify that an old invitation cannot reopen a completed or closed share.
7. Use the operator checks in the runtime guide. `scripts/beta-local.sh down` stops the local profile when finished. Never use the local issuer, mail viewer, development certificate or trial tester list on a public host.
