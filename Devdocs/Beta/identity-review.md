# Identity and trust review · 2026-12-26

Independent source review of the current uncommitted beta checkout. Base commit: `5366f15cff252d272a456489e9297e9cd726eaa7`. The SHA-256 values below identify the reviewed file contents. This is a source review, with no new test execution or live provider activity.

## Dispositions

| Finding | Result | Evidence |
|---|---|---|
| H1 · logout and expiry during direct transfer | Addressed in source | Workspace installs a session watcher, closes the peer on logout/expiry, and broadcasts logout across tabs. The signaling client reports explicit authorization denial even while stepped back and the controller closes the peer. Network failures remain separate. Server session and allowlist are checked on subsequent requests. |
| M1 · sessions after completion | Addressed in source | The completion transaction journals the final report then ends active sessions and releases held places. Subsequent ping requests require an open share. Repeated completion is idempotent. |
| M2 · arbitrary join IDs | Addressed in source | The preview applies account and address limits before checking existence, and checks for an existing share before creating per-share rows. Signaling joins require a server-issued grant. |

## Evidence limits and hosted conditions

These dispositions cover code paths inspected. They do not establish execution of browser logout races, suspended tabs, concurrent completion or rate limiter behavior on the target database. Confirm the regression tests and browser results at the final candidate revision. A live service may take up to the next check-in to observe a server-side allowlist removal. Browser suspension can delay timers until the tab resumes. The server cannot directly terminate a remote browser's established peer channel.

Before real use, verify real Auth0 email delivery and verification, Google and Apple callback and verified address claims, HTTPS, secure cookies, session expiry, private relay addresses, and effective client IP handling at the trusted proxy. Configure the same allowlist in the application and tenant, rotate the action secret revision when it changes, and confirm scheduled deletion and backup expiry. Run an independent review of the final transfer and recovery implementation once complete. No real provider tenant or deployment was exercised in this review.

## Reviewed file hashes

| SHA-256 | File |
|---|---|
| `5384daca6d8b82384454ce240507c7bd3b4724ab24e8f2734d2fab5d0ca30b9f` | [frontend/src/lib/account.ts](../../frontend/src/lib/account.ts) |
| `63a72bd3fc19e870ecfb37db66a2c671c49bf749bd4d7ea563f699fe69fdd6eb` | [frontend/src/lib/connect/controller.ts](../../frontend/src/lib/connect/controller.ts) |
| `70f6e2daa1d3ebd8cb2753ea792f2f041d6c1b1f39d7fe383fc73913c926491a` | [frontend/src/lib/signaling/client.ts](../../frontend/src/lib/signaling/client.ts) |
| `7483d6a693dee53fff76cd49631c5358215814891e31f790b89478526b7f0a41` | [frontend/src/routes/app/+page.svelte](../../frontend/src/routes/app/+page.svelte) |
| `2b2c793d760a6fd6b20429e929617a7aa4771034e26ca770f21fe1b77f2ed3ea` | [backend/app/Identity/IdentitySession.php](../../backend/app/Identity/IdentitySession.php) |
| `de4ddd1eec974fce9944f55b8ee17712e869c27b85c05a1139c65f9544af2bc7` | [backend/app/Identity/OidcClient.php](../../backend/app/Identity/OidcClient.php) |
| `948c73e2c9e01fe8dbb0a22421d8986b985b6edc15fe914dc6bb00a0855055b2` | [backend/app/Http/Controllers/Identity/IdentityController.php](../../backend/app/Http/Controllers/Identity/IdentityController.php) |
| `d68f26e097ac538cf422db9e5d45a46f4416e992e030b0c68e924090dba6d65b` | [backend/app/Http/Controllers/Beta/ShareController.php](../../backend/app/Http/Controllers/Beta/ShareController.php) |
| `72eed6a3eb5cc24c9ccab611f6a1b2e8776afc4f78e6ba1e40baf1ddcd290fe3` | [backend/app/Signaling/InvitationLimiter.php](../../backend/app/Signaling/InvitationLimiter.php) |
| `84cda8d6576e5bc02f2561d66638cb1ed1fde88cddd7f100bd1836a8660aa5bc` | [backend/app/Signaling/JoinGuard.php](../../backend/app/Signaling/JoinGuard.php) |
| `1f52b738ee9d9330321d7cc678c163eec86f1ce1bd2fb53c17b01f67210f3eeb` | [backend/app/Signaling/MessageHandler.php](../../backend/app/Signaling/MessageHandler.php) |
| `97663096d3758a3063b60e266fda7770b5fa73bfb76d668d799912ab26500d03` | [backend/app/Signaling/TransferGate.php](../../backend/app/Signaling/TransferGate.php) |
| `f89ac00d8674a0dc9d22b4a0c142348ecd48ccc737eadcbd1409f44189e24e39` | [backend/app/Signaling/Access.php](../../backend/app/Signaling/Access.php) |
| `e9fa995d8d0ebfdea4a8f65b69226bed4bd8cd3bafb43be0582e2818beba517b` | [backend/app/Signaling/Presence.php](../../backend/app/Signaling/Presence.php) |
| `8f71b13f18193e3a5ca2bee077a871864ea6adc92fd202c000ee8afab4836e5d` | [backend/app/Signaling/SessionPrincipalVerifier.php](../../backend/app/Signaling/SessionPrincipalVerifier.php) |
| `4ac57aedd956c559e6dc1bd66bde7ab62bb5fd10ec3f9752f08f2c32fd60395c` | [backend/app/Signaling/ShareTransaction.php](../../backend/app/Signaling/ShareTransaction.php) |
| `c5ecd34719f179a570bec40d4190017fcb0c3283df2e45466e0f3d8f77ceed85` | [deploy/identity-managed/main.tf](../../deploy/identity-managed/main.tf) |
