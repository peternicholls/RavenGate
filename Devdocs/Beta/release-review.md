# Beta release readiness review

Read-only source review of the RavenGateQ checkout on 26 December 2026. The
hashes below identify the inputs examined. The checkout was changing during
review, so check the pins before reusing this assessment. No live provider,
public host, real user, or running server was accessed. No tests were run by
this reviewer.

## Findings and disposition

### Medium — Explicit sign out can leave a local transfer running during an outage

[account.ts](../../frontend/src/lib/account.ts#L96) waits for the server before
clearing local state and broadcasting sign out. The [header](../../frontend/src/routes/+layout.svelte#L17)
shows an error when the request fails. A direct transfer in another tab can
therefore continue after someone presses Sign out if the service is unreachable.
Immediately revoke local access in all tabs on an explicit sign out. If the
server cannot confirm logout, explain that the remote session may still be
active and provide a retry. Keep passive outages nonfatal. The parent agent
has been informed.

### Medium — Session access and physical retention have different clocks

[IdentitySession](../../backend/app/Identity/IdentitySession.php#L23) checks the
eight hour authentication deadline and removes stale claims when a request
examines them. [BetaPrune](../../backend/app/Console/Commands/BetaPrune.php#L60)
deletes database sessions based on last activity. A session used just before
the authentication deadline may retain encrypted identity fields for nearly
another eight hours without a request. [ADR 011](../adr/011-privacy.md)
now distinguishes access expiry and inactivity cleanup. Make the maximum
physical retention explicit to the host operator, or add a separately
indexed absolute session expiry and prune against it. Host backups have their
own retention.

### Medium — Application event retention does not cover the log stream

[EventLogger](../../backend/app/Signaling/EventLogger.php#L36) writes a database
row and emits a redacted event to the configured log stream. The
[pruner](../../backend/app/Console/Commands/BetaPrune.php#L23) removes database
rows after seven days. [The public privacy page](../../frontend/src/routes/privacy/+page.svelte#L28)
should specify database retention and separate host, PHP and provider log
retention. The [Nginx template](../../deploy/hosted/nginx.conf.template#L30)
disables access logs, but error logs and upstream logs need explicit
retention and query redaction. The parent agent has been informed.

### Medium — Anonymous visits generate database sessions

The [root layout](../../frontend/src/routes/+layout.svelte#L13) requests
`/api/session` on each public page. The route uses Laravel's web session
middleware, which saves a database session and sets a cookie for a new
visitor. The hosted edge applies a general 30 requests per second per
address and a tighter login/join limit, leaving the session endpoint
unrestricted within that general limit. This increases database writes and
can create many short lived rows. Consider a read only anonymous session
probe or stricter session rate limits and a short guest lifetime. Retain
the session and CSRF flow for actual sign in. The parent agent has been
informed.

### Medium — Hosted checks need to reject incomplete schemas

The original host check only displayed `migrate:status`, which may succeed
with pending migrations. The current [host check](../../scripts/beta-host-check.sh#L16)
calls the new schema check and the [configuration check](../../deploy/hosted/check-config.php)
checks the migration repository and required tables. Confirm the final
installer smoke covers pending migrations and missing tables before promotion.
This finding was reported during review and appears addressed at the current
source pin. No runtime verification was performed by this reviewer.

## Local beta fit

The source implements authenticated, selected tester invitations, explicit
approval and a fresh bilateral short code before exposing the transfer
channel. The [connection controller](../../frontend/src/lib/connect/controller.ts)
limits routes to STUN and rejects reported relay candidates. The user can
inspect browser transport statistics through [Connection details](../../frontend/src/lib/workspace/ConnectionDetails.svelte).
Those statistics cannot establish the physical route under Tailscale.
The [privacy guide](../../frontend/src/routes/privacy/+page.svelte) discloses
the discovery service, optional DERP risk, and recipient control of saved
files. File verification and service completion attestation are distinct.

[Recent transfers](../../frontend/src/lib/workspace/RecentShares.svelte)
allows reopening and closing unexpired invitations. Its completed list only
includes shares still inside the original 24 hour invitation window, so the
label “Completed in the last 24 hours” can omit a recently completed share
created near its expiry. This is a low priority wording issue. Change the
label to describe the invitation window or record a separate completion time
and define an appropriate retention policy.

The [host installer](../../scripts/beta-host-install.sh) requires an explicit
apply action, checks configuration and runs migrations. The hosted package
contains the static site, production dependencies, managed identity template
and local installation scripts. The source includes a disposable installer
smoke. Its results do not establish that the selected public host, mail
delivery, live Apple and Google connections, or real network pairs work.

## Before admitting real users

The [privacy inventory](../adr/011-privacy.md#before-real-users) requires the
owner and host operator to approve retention, identify the deletion executor,
configure provider and mail retention and encrypted backup expiry, and
verify deletion after restore. Configure and qualify the actual HTTPS host,
worker capacity, proxy settings and pruning schedule. Validate the real
identity providers and email verification with selected accounts, then
exercise the direct transfer on separate networks. Source inspection and
local simulations cannot establish these outcomes. No public deployment or
release approval is recorded here.

## Input hashes

SHA-256 of the files read during review, captured after the initial findings
were reported. Findings above identify earlier observations where applicable.

| File | SHA-256 |
|---|---|
| `.specify/memory/constitution.md` | `d113ae2403882a649cf5049878a61d6bc183f876199e2714b1bb4d2936d1c244` |
| `Devdocs/PRD.md` | `219c87d6f005dfae9163bbf234568c31c4664c821ff7e63b6dd7d9b51f6bd10e` |
| `Devdocs/adr/011-privacy.md` | `ba01aadadf2e1a1c4301d14a1b5890719012fa3550ae5b42fa6a9db5a92abc98` |
| `BETA.md` | `847da83aab31a8b756a0884f0ce59578597325060550e9f61d1020328ba5b8d5` |
| `Devdocs/runbooks/beta-runtime.md` | `de34aa98389a23fed16772c7c997dbc1d593d27118c1ddf9c73bc6c6cd13055e` |
| `Devdocs/runbooks/signaling.md` | `55c0468272f5e4b89645d89f3a4fba6093c01279f19d93b03f4ba5226c7b66d9` |
| `backend/app/Identity/IdentitySession.php` | `f55cfd6a795cb2f5783ffaee119b7328aa7a2b84d87e091d88881de420b768ee` |
| `backend/app/Identity/OidcClient.php` | `de4ddd1eec974fce9944f55b8ee17712e869c27b85c05a1139c65f9544af2bc7` |
| `backend/app/Identity/PrivateDatabaseSessionHandler.php` | `4efb5733ed2ad384c4dc67c83e39ae9710654e2dcc8c32099b12e196e5c76ab9` |
| `backend/app/Http/Controllers/Identity/IdentityController.php` | `948c73e2c9e01fe8dbb0a22421d8986b985b6edc15fe914dc6bb00a0855055b2` |
| `backend/app/Http/Controllers/Beta/ShareController.php` | `17acf1b4b4f236cf486582f7b0e0aab2e60111c8e37ab8bb83a989b7c46b750f` |
| `backend/app/Console/Commands/BetaPrune.php` | `edac76d3d873f142441d1ffcd640cd95a733ce534f2a5c9dd3a19ce387558790` |
| `backend/app/Signaling/EventLogger.php` | `e55cc6cbaddd9a017463729476fae30261b037be1ddd6e3d498af9a5d6004ef9` |
| `backend/app/Signaling/RedactingFormatter.php` | `ffc792fbd31a7b2e1b49f9929f0bc3458e661fb074204c56ba28db2dd1569031` |
| `backend/config/identity.php` | `a103a22211e45a5bf684349879b7f3a8b1b6587848a475a09344271a2a65bb5d` |
| `backend/config/session.php` | `f80a6af12caf97185b4ec318e230082554da8079e5b8fbf9b2f66ebc7c8308f5` |
| `backend/routes/web.php` | `147a0b15204575ef924e7c4366d9f1411af631bc8760815af8c78593fc381d59` |
| `backend/routes/beta.php` | `11fdebb29dd8dbafd151c3916542e83f328f64e4f720b888657ba32843c948ef` |
| `frontend/src/routes/+layout.svelte` | `f399adf59da7b875e9f09df68d37c2fcab43bbe0ddd04bab14ad61d98f707bbf` |
| `frontend/src/routes/+page.svelte` | `f56d1d7f17a4fd3ef4f2c78d334a71fb377a5bcf77cb57bb20d6b646287d9acb` |
| `frontend/src/routes/app/+page.svelte` | `ff2f6bac08ab04199ef744acdb634e276427c61231bb7109ca2ae6585d2e1d4d` |
| `frontend/src/routes/privacy/+page.svelte` | `8e732448a2c6054290175ee82c56c047a8dd7fc0e6f59bbfaa68bae1e58a30e7` |
| `frontend/src/routes/technical/+page.svelte` | `bb16b572a1279d7abe60284fc38b8e1ad096b79d0f9a0bcbf8555c8aaf8b0e34` |
| `frontend/src/routes/help/+page.svelte` | `de56a0589ba38bf49da85d2f2e43da9afc18d0c4ae31f2a89c55360833d1bb96` |
| `frontend/src/lib/account.ts` | `c1cb49e09f0e1974346dfdf09ae200e166aa7fa37887e5ce45a5b1a89e8bea4f` |
| `frontend/src/lib/connect/controller.ts` | `8cd237407e97b994b1f5bb66242a3fda796e7ee5a00f5a9f52547bd1d514deb2` |
| `frontend/src/lib/connect/rtc.ts` | `87b4cbfdfa95e074d406dcbad1c37eea7dd752d9740d96ecf15a732892853d02` |
| `frontend/src/lib/workspace/RecentShares.svelte` | `71ca48b617519cf59448b0abe1a186ffcd5d964b9426c9954a59f7c6b50b7ec3` |
| `frontend/src/lib/workspace/TransferPanel.svelte` | `80cca500e805675e024afbcbb62a212429d1fc17a297db4a644adab3e9116610` |
| `frontend/src/lib/transfer/controller.ts` | `85bffff5c0f12141e41e5cf653901c2bc8fa0ad3cc3d39d687fbe35a49315cde` |
| `deploy/hosted/nginx.conf.template` | `ad640efdd679465cdbcbecac817581a184f34540054cd7f8fc9e4eb1db324c5f` |
| `deploy/hosted/apache.htaccess` | `d3ef6492481384008194601f1cbdf60e5e927f0cfaa385da0e0e8e09f52cdccf` |
| `deploy/hosted/check-config.php` | `65ec125617602d0a5714b9f9d51505c73215e3e714203ef1d1ace6d5986de124` |
| `deploy/hosted/.env.example` | `6d2ace2c935cf910223d785e54514dac22ff2b5bd59ed548dfc2367403f6c851` |
| `deploy/identity-managed/main.tf` | `c5ecd34719f179a570bec40d4190017fcb0c3283df2e45466e0f3d8f77ceed85` |
| `deploy/identity-managed/login.js` | `599db9f06d77bad1da91d7a3ae81b0d333a2f966e8b3ef341909b628d3bb95d7` |
| `deploy/identity-managed/registration.js` | `49902003afc477e6e268f9e0a64409c463231078a5ca3997a832d1d3024047d4` |
| `deploy/identity-managed/README.md` | `457d983c4211363a86ba20249f64c4f155e51793fed895b4ba4917c347be725b` |
| `scripts/beta-host-install.sh` | `e69c60dcc899d49008883d7337ffa26d6c0664017b386b8d4513233691447d3b` |
| `scripts/beta-host-check.sh` | `bb1dce98a2a5e452e4cc0573872d92ee7ff386c543ebf492e8a02a0b027d9a08` |
| `scripts/beta_package.py` | `3eecf3cd5a51d82ee3eb3fd002373323feaaa966c57c2140d43b6826b48bee9a` |
| `frontend/beta/identity.spec.ts` | `8e916f60b2e0b52bc06e95f09db31029fff4d71bba1aa99ce3f7002cb9129abc` |
| `frontend/beta/transfer.spec.ts` | `fed351975a0579e412d3f091ae69b029a1ab4c7b6c18e1f639fb76f46d195629` |
| `frontend/beta/recovery.spec.ts` | `309713fc12064fb6f382f2810ed8d11a1355a4ffb57dd69223d39847b6b11704` |
| `backend/tests/Feature/IdentityTest.php` | `1c901fe2fc534f55881aec9b2efb2dccfffda0a000710d9f72e432caa26ec42b` |
| `backend/tests/Feature/PrivateSessionTest.php` | `03be9f5409ea57358594b91329edb1fb1f145e165ac21e77ac45aea114d0b127` |


## Source recheck · 26 December 2026

The original observations above describe the earlier source. The following
results apply to the current pins. The checkout remains active, so refresh the
pins if these files change. This was a source review only.

| Finding | Current disposition |
|---|---|
| Sign out during outage | Addressed in source. Local transfer shutdown and cross-tab notification precede the server request. A pending flag blocks account use and the header offers a retry if the server did not confirm. Unit and browser regression scenarios are present. |
| Public page session creation | Addressed for the normal guest landing flow. The root layout skips the session request for guests on public pages. The Nginx template limits direct session requests to 30 per minute per address with a burst of 15. The Apache runbook requires equivalent edge limits. Shared network capacity needs host qualification. |
| Physical session retention | Addressed in source. The database handler sets an indexed absolute purge deadline from the original authenticated expiry and limits guest inactivity to 15 minutes. The pruner deletes rows past that deadline. The migration gives untouched legacy rows 15 minutes before deletion. A legacy session used during that interval adopts its original authenticated expiry. Cleanup runs on the next successful schedule. |
| Event log retention | Addressed in the public notice. Seven days applies to application database events. Host logs, provider records and backups have separate retention. Configure redaction and expiry with the actual host. |
| Hosted schema checks | Addressed in source. The host check compares applied migrations and required columns. The installer smoke includes rejection of a missing migration and a missing core column. The check covers column presence. Host qualification still includes indexes, constraints and the seeded capacity row. |
| Recent invitation label | Addressed. The list describes completed recent invitations and displays the invitation creation date. It remains limited to the original share window. |

## Remaining release boundaries

No additional local feature blocker was identified by this source recheck.
The final candidate still needs its full test and package evidence. The
reviewer did not run tests or access a live provider, public host, user data or
running server.

Real hosted use requires the owner and operator decisions in
[ADR 011](../adr/011-privacy.md#before-real-users), including retention,
provider account and mail deletion, backups and responsibility for requests.
The actual public host, TLS, worker and proxy capacity, managed identity
tenant, live Apple and Google login, email delivery and two separate networks
remain unverified here. No deployment or release approval is recorded.

### Recheck input hashes

| File | SHA-256 |
|---|---|
| `frontend/src/lib/account.ts` | `9721bdc15399be3c11fc7eead5a7df34d05c250e561ce17938fb593ab1d79815` |
| `frontend/src/routes/+layout.svelte` | `0add324f63ea587d71e5ae273260a19ad87b83ba80ca3b78c0a9b26191340466` |
| `frontend/src/routes/app/+page.svelte` | `fca8036f03289867be098266c38d49dac935cc71be7905d040c11c14a4bc9359` |
| `frontend/src/lib/workspace/RecentShares.svelte` | `faec7da4b6d25a8196137d56958220b597a5cef3ec257dbd13019588512af49f` |
| `frontend/src/routes/privacy/+page.svelte` | `84420f8b775fb64cd286fd87887cafa7a8adf6551f39d2281823495dffee4a6b` |
| `backend/app/Identity/IdentitySession.php` | `f55cfd6a795cb2f5783ffaee119b7328aa7a2b84d87e091d88881de420b768ee` |
| `backend/app/Identity/PrivateDatabaseSessionHandler.php` | `4a097c353432271544c40493d214ce3adcaef5e0cbdc59302143497cf5870a30` |
| `backend/app/Console/Commands/BetaPrune.php` | `bbd65b50fc0de006f8ff6b379114d8cd7832335c28841f81f91f62c0e050b43d` |
| `backend/database/migrations/2026_12_26_000002_bound_session_retention.php` | `cd3d817b64cdfb20bd8257adfbb135986c4d812b87b4c8bad54e545aa8179bb5` |
| `backend/app/Signaling/EventLogger.php` | `32fc6b7b5c0a0b5eaaf3822c35766fbfee7a55643d7449d8fc577e4068381715` |
| `deploy/hosted/nginx.conf.template` | `0376016f8e8ae578d895c47ebd1a4d5adab0fb243341e871781f8badd3a343dc` |
| `deploy/hosted/check-config.php` | `bdaca11581c313f24320b976057ab3c6a1f64a8f23c8d023ed42a34b0079d278` |
| `scripts/beta-host-check.sh` | `bb1dce98a2a5e452e4cc0573872d92ee7ff386c543ebf492e8a02a0b027d9a08` |
| `scripts/test-host-install.py` | `99d10c3f7c52c3ecc2efdce59338590a747406e5bf50a07d489f047831b5deb9` |
| `Devdocs/adr/011-privacy.md` | `fbb4907d825b0aa75d247981fd0709a976bc65aa2e561b9fbf98b14147c8c40e` |
| `Devdocs/runbooks/beta-runtime.md` | `52222f2f2ac63d35695c6812b3fbd1d2e782e3f092bcc48c062d1c4e3b7df250` |
| `frontend/tests/account.spec.ts` | `2798cbbcb1f4557f2c103365a9f7a90dc2f69d0431a59a0ccdb4ee73751c0b28` |
| `frontend/beta/workspace.spec.ts` | `b4a8961414b9e57ea0ffad1d60a6e1555a1edefcc20f679acc61806e462b566d` |
| `backend/tests/Feature/PrivateSessionTest.php` | `49db8f6fa444f8e2813d1b7876a003a735e0b676f414280b9ae5709c54289ba6` |

## Launch path recheck · 26 December 2026

This source review covers the latest identity, signaling UI, hosted preflight,
local trial and help changes. The file hashes below identify the source read.
No runtime, installation, network or live account verification was performed.

- **Approval and mismatch**. The sender's approval controls use verified
  request identities from the authorized share response. Signaling state
  filters the displayed requests by current pending IDs. A mismatch clears
  the old approval and waits for a verified request before offering a new
  approval. The source includes regression scenarios for this ordering.
- **Sign out and privacy**. Local sign out stops transfers before the network
  request, blocks further account operations while pending, and offers a retry.
  The public landing skips anonymous session requests. The Nginx template
  limits direct session requests, and the Apache guide calls for equivalent
  host controls. Indexed session expiry and cleanup cap retention at the
  original authentication deadline. Identity events contain outcome categories.
- **Hosted preflight**. Configuration checks cover required sign-in methods,
  secure session settings, valid Laravel encryption keys, independent signaling
  keys, migration status, required columns and the capacity row. The installer
  smoke includes invalid key and provider settings, missing migrations, missing
  columns and capacity drift. The online issuer check verifies discovery and
  endpoint origins. It does not authenticate with each social provider.
- **Local trial and verification**. The launcher uses temporary Chrome profiles
  and the generated local certificate key, checks the local issuer before
  entering synthetic credentials, and removes its temporary profiles on exit.
  The public sample is generated locally. The file verification page hashes
  a selected local file and compares a supplied fingerprint. The source
  includes sample transfer and independent digest scenarios.

No new material local feature blocker was identified in this source recheck.
The application check confirms schema structure and the required seed row.
Database constraints, index definitions, actual web server behavior, and live
identity connections still require host qualification. The trial uses a
local certificate exception scoped to the generated key. Local provider
simulations do not establish live Apple or Google sign-in.

Before real users, the owner and host operator must settle the retention and
backup decisions in [ADR 011](../adr/011-privacy.md#before-real-users), configure
the host and providers, and verify email delivery and direct transfers across
separate networks. Run the final candidate's tests and installer smoke after
the final changes. The reviewer has not run those tests.

### Launch path input hashes

| File | SHA-256 |
|---|---|
| `frontend/src/lib/connect/controller.ts` | `ffeb781a50819b17e2d39abaf7c8e304afc959f9019cbcb0f690c9e7ebb00ec0` |
| `frontend/src/lib/connect/rtc.ts` | `87b4cbfdfa95e074d406dcbad1c37eea7dd752d9740d96ecf15a732892853d02` |
| `frontend/src/routes/app/+page.svelte` | `76c2a98cfccfc03531a04be73f98f3ba7ce3efdd48a9c14bf1c2d703c5f4e880` |
| `frontend/src/lib/account.ts` | `9721bdc15399be3c11fc7eead5a7df34d05c250e561ce17938fb593ab1d79815` |
| `frontend/src/routes/+layout.svelte` | `1360670398d320a3af5f1b87d2a6d124e6444d7ff31a6a3257dd40aaff61dfe0` |
| `frontend/src/lib/workspace/TailnetHelp.svelte` | `55c6b15c2634634e8ec0d41efb29f733e3d19c5fe5b0fceec38a8b7afed2b274` |
| `frontend/src/lib/site/SampleFile.svelte` | `ed6f69ff0e7905b536794743e8da86a9ff61d385825d1a662523c0fd16355eee` |
| `frontend/src/lib/site/sample.ts` | `e7e735d9e6e51f127a2e02448c3a60711225e9f38ffa072567ae244ea7781abb` |
| `frontend/src/routes/verify/+page.svelte` | `689fd429603e744db43bf418d0452e02e727e484af91eb05b2ad6ba589e786ff` |
| `frontend/src/routes/help/+page.svelte` | `56ffe655df57ed9f8d9a18939dfea0a630f43d649c3dd32544d527880e71555d` |
| `frontend/src/routes/privacy/+page.svelte` | `f12a71e334fd518e8c4c9c52d0a4f353a6bf7a61a823117bad6179a832c6dbfd` |
| `backend/app/Identity/IdentitySession.php` | `f55cfd6a795cb2f5783ffaee119b7328aa7a2b84d87e091d88881de420b768ee` |
| `backend/app/Identity/PrivateDatabaseSessionHandler.php` | `4a097c353432271544c40493d214ce3adcaef5e0cbdc59302143497cf5870a30` |
| `backend/app/Identity/OidcClient.php` | `de4ddd1eec974fce9944f55b8ee17712e869c27b85c05a1139c65f9544af2bc7` |
| `backend/app/Http/Controllers/Identity/IdentityController.php` | `f00e7aa8ff2482eceef13dd2105e8f5090407e86a348ac4c184b2aa1f8f3d673` |
| `backend/app/Signaling/EventLogger.php` | `32fc6b7b5c0a0b5eaaf3822c35766fbfee7a55643d7449d8fc577e4068381715` |
| `backend/app/Http/Controllers/Beta/ShareController.php` | `17acf1b4b4f236cf486582f7b0e0aab2e60111c8e37ab8bb83a989b7c46b750f` |
| `deploy/hosted/check-config.php` | `3b32091ec4214a8b55d344ed7125aaa1b63c1f63d2e07fc08c846e4733f1a917` |
| `deploy/hosted/nginx.conf.template` | `0376016f8e8ae578d895c47ebd1a4d5adab0fb243341e871781f8badd3a343dc` |
| `scripts/beta-host-check.sh` | `3aff775c1c559e285d497c246e4904f921c83792b94ca90939e6e4f6083bac53` |
| `scripts/beta-host-install.sh` | `e69c60dcc899d49008883d7337ffa26d6c0664017b386b8d4513233691447d3b` |
| `scripts/test-host-install.py` | `107d09402594a05e64be5e109c47204b3a3b1e138be3d5b2a7bb100716b41182` |
| `scripts/beta-trial.mjs` | `7aead19a406c9f620721bf4b87b07e545c6358aa76b3b666d590fbe34dc922a2` |
| `scripts/beta-local.sh` | `f458c3f32f78b68111a1d8de4c802bcb499623d438b4f9a2e7285af4b8f1e23a` |
| `frontend/tests/connect/controller.spec.ts` | `ea127452c7bd2ff73d7db664356f20d4d32845f44a8337e9eaf5cbf52f58b16b` |
| `frontend/beta/connection.spec.ts` | `443e40fbc0ee7f1058454ca4a5f445b7d0477e3f7b68ccfa959839a57cc0ab5b` |
| `frontend/beta/sample.spec.ts` | `caafd97dd762b2923d4edd98c07986ccedebec4d09ede9ea2c784ec82d5715ad` |
| `frontend/beta/verify.spec.ts` | `bccae4903f2b7496692fed19f4df0b62d7580bb9094e7b118f55d01eb4954675` |
| `frontend/beta/workspace.spec.ts` | `1319e2c09fb4914dd8da22cc2347d0b5a24519b4f894321b452b1e2b4bb72e01` |
| `backend/tests/Feature/IdentityTest.php` | `f6b1e0fb94a94f2619857171b0ebe950547934bee89a0a8ed18fd2f62c01266d` |
| `backend/tests/Feature/PrivateSessionTest.php` | `49db8f6fa444f8e2813d1b7876a003a735e0b676f414280b9ae5709c54289ba6` |
| `Devdocs/adr/011-privacy.md` | `fbb4907d825b0aa75d247981fd0709a976bc65aa2e561b9fbf98b14147c8c40e` |
| `Devdocs/runbooks/beta-runtime.md` | `4427f3f1cd2944a2d8c23ef03ea2233370030fc1e3b57f90a55b9006728140fa` |
