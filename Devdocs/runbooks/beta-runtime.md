# Running and installing the selected tester beta

## Local site from the source checkout

The local environment uses Docker Compose, PHP-FPM, MariaDB, Nginx, Keycloak and Mailpit. All exposed ports bind to loopback. The local Google and Apple buttons open synthetic OIDC brokers. They do not contact Google or Apple.

From the repository root, build the static site and start the services.

```sh
cd frontend && npm ci && npm run build && cd ..
scripts/beta-local.sh up
scripts/beta-local.sh verify
scripts/beta-local.sh status
```

Open https://localhost:9443 using the [trial windows](#isolated-mac-trial-windows). Verification email appears at http://127.0.0.1:8025. The local CA is in `.artifacts/beta-runtime/tls/ca.pem`. The launcher verifies the certificate and scopes trust to the trial profiles. The script does not modify system trust. Browser tests run in isolated contexts.

The private `.artifacts/beta-runtime/accounts.json` contains synthetic account credentials for local testing. Keep it private. The administrator credential used by automation is stored separately in `smoke-credentials.json`. The preconfigured sender and receiver can sign in immediately. To try registration, use `beta-owner-register@example.test`, follow its message in Mailpit and sign in. The automated registration suite uses indices 0 through 75 and isolated browser pairs use 80 through 89. Additional interactive seats include 76 through 79 and 90 through 100. Google and Apple simulation credentials are under `simulated_providers`.

```sh
cd frontend
npx playwright test --config beta.config.ts beta/identity.spec.ts --project chrome --project firefox
cd ..
scripts/beta-local.sh down
```

Stopping preserves the isolated database, identity and mail volumes. `scripts/beta-local.sh reset --yes` deletes those local volumes and generated credentials. Use it only when the local test data can be discarded. The `up --api-only` option starts a placeholder page for backend development.

### Isolated Mac trial windows

The source checkout includes `scripts/Open RavenGate.command`. It starts the local stack when necessary. It checks the dedicated local certificate chain, hostname and server key and uses two temporary Chrome profiles. System trust and regular browser settings remain unchanged. The normal local site uses a private CA. An ordinary browser may show a certificate warning. No public server should use this development certificate.

- Double-click the command for one pre-signed-in sender and one recipient.
- Use `"scripts/Open RavenGate.command" --signed-out` for two unsigned profiles and the registration workflow.
- Use `"scripts/Open RavenGate.command" --check` for a headless two-account OIDC readiness test and a local check of the 33.6 MB sample download. Interactive windows use Chrome’s own save prompt. The automated check uses a disposable destination.

## Independent hosted rehearsal from the source checkout

The rehearsal renders the hosted Nginx template and runs it with its own database, identity realm, TLS certificate and mailbox. It uses 127.0.0.1 as the browser host so cookies remain separate from the local site.

```sh
scripts/beta-host-rehearse.sh up
scripts/beta-host-rehearse.sh verify
scripts/beta-host-rehearse.sh browser
scripts/beta-host-rehearse.sh status
scripts/beta-host-rehearse.sh down
```

The site is https://127.0.0.1:9543 and its mailbox is http://127.0.0.1:8125. Its private state is under `.artifacts/beta-host-rehearsal`. The same `reset --yes` command removes only the rehearsal data. The rehearsal tests the hosted proxy and application configuration with local identity services. It cannot establish that a public host, mail provider or social account works.

The 2026-12-26 rehearsal passed Nginx syntax, hosted configuration, schema and migration, HTTPS header, health and issuer discovery checks. The browser step exercises registration, verification in the test inbox, refusal of an uninvited account, both simulated brokers, the public site, a sample handoff and an independent digest check. Allow the sign-in limits to reset before immediately repeating a full run.

## Hosted installation

1. Verify the release archive against its SHA-256 sidecar and the extracted files against `SHA256SUMS`. Extract to a new versioned directory outside the public document root. Keep the previous working version and a database backup available for recovery.
2. Provision PHP 8.4.1 or later in the 8.x series with PDO MySQL, OpenSSL, mbstring and the standard Laravel extensions, a transactional MariaDB or MySQL database, a public HTTPS origin and an application account with write access to `backend/storage` and `backend/bootstrap/cache`. The locked Symfony dependencies require PHP 8.4.1. The PHP web runtime needs a 60 second execution limit. Check the actual host worker count, proxy timeout and streaming behaviour against the [signaling runbook](signaling.md).
3. Configure the dedicated managed identity tenant using [the identity setup guide](../../deploy/identity-managed/README.md). Set up the sender for verification mail and register the public callback with Google and Apple. Keep the tenant secrets in the host secret manager.
4. Copy `deploy/hosted/.env.example` to `backend/.env`, set permissions to 0600 and fill in the public origin, database, OIDC settings, selected tester addresses and independent random keys. Set `APP_KEY` with `php artisan key:generate` from `backend`. Generate the signaling key from at least 32 random characters. Never serve `backend/` as the document root.
5. From the extracted root, apply the installation after backing up the target database. The command runs migrations and checks the configuration.

```sh
scripts/beta-host-install.sh --apply
scripts/beta-host-check.sh
```

For Apache shared hosting, use `scripts/beta-host-install.sh --apply --apache` on the fresh extracted version. It installs the front controller and `.htaccess` in `frontend/build`. Set that directory as the document root. Apache 2.4 needs rewrite and headers support. Configure the host or edge to rate-limit `/api/shares/join` and `/api/session` by client IP before PHP and to limit authentication requests. The Nginx reference limits session requests to 30 per minute per IP with a burst of 15. Measure the effect of shared NAT addresses at the intended site. Ensure the host omits query strings from access logs for authentication and identity routes. Disable response compression and buffering for `/signal/stream`, and qualify long polling as well.

For Nginx, render a configuration with the real domain, absolute installation path, PHP-FPM socket and certificate paths. The output must be a new file.

```sh
scripts/beta-host-configure.sh beta.example.org /srv/ravengate/current \
  unix:/run/php/php-fpm.sock /etc/tls/ravengate.pem /etc/tls/ravengate.key \
  /tmp/ravengate-nginx.conf
```

Review the generated configuration, place it in the Nginx HTTP configuration and run `nginx -t` before reloading. The template limits join requests before PHP, disables access logging for this site and turns off FastCGI buffering for signaling. Configure any upstream proxy to preserve the same protections. If it terminates TLS, configure the trusted server boundary so PHP receives the actual HTTPS state. Never trust arbitrary forwarded headers. Apply the [PHP settings](../../deploy/hosted/php.ini) to the web runtime.

Schedule the following command every 15 minutes using the host scheduler. Substitute the actual paths and PHP binary.

```cron
*/15 * * * * cd /srv/ravengate/current/backend && /usr/bin/php artisan beta:prune --no-interaction
```

Check the public service after activation. The online check contacts the configured issuer’s discovery endpoint and verifies its endpoint origins. It checks the anonymous session for email registration, Apple and Google. No user credentials are submitted.

```sh
scripts/beta-host-check.sh --online
```

Use a selected tester account to verify registration, mail delivery, Google and Apple sign-in, sender approval, bilateral short code comparison and a real transfer between separate networks. Record browser and network conditions. Direct connectivity depends on those networks and has no RavenGate relay. The local rehearsal cannot prove public provider credentials, mail delivery, host capacity or Internet connectivity.

## Operations and recovery

The seven-day application event deletion job covers the database. PHP-FPM stderr, container logs, proxy errors, identity and provider logs follow separate policies. The operator must restrict access and set rotation and deletion on those streams, including backups, before real-user testing. Keep query strings and request bodies out of every sink, including critical error logs. Verify with synthetic marker values through the actual proxy, issuer and log collector. A local database cleanup test cannot establish what the host retains.

Monitor `php artisan signal:health`, `php artisan signal:check`, the prune schedule, database capacity and host worker saturation. Keep the application allowlist and managed tenant allowlist in sync. Retain only the approved metadata and follow the [privacy inventory](../adr/011-privacy.md) for backup expiry and deletion verification.

For a failed deployment, stop traffic to the new version, restore the previous application version and verify health and signaling. Database changes may require a separate restore from the predeployment backup. Rehearse the restore on the chosen host before admitting real users. Keep production secrets and user data out of source control and test evidence.
