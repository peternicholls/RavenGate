# Managed identity setup

This Terraform configuration targets a dedicated Auth0 tenant for the public beta. It creates the confidential web application, email and social connections, verification email template, tenant branding, and two actions that restrict this application to selected testers. Application checks independently enforce verified email and the same allowlist.

## Prerequisites

- A dedicated Auth0 tenant and a Management API machine application with permissions to manage clients, connections, actions and email templates. Set `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` and `AUTH0_CLIENT_SECRET` through the operator's secret manager.
- A public HTTPS origin and an email provider configured in the tenant. Verify the sender address and configure delivery before enabling registration.
- Google OAuth web application credentials and an Apple Services ID, team ID, key ID and private key. Register the Auth0 callback `https://TENANT_DOMAIN/login/callback` with each provider. Configure Apple's web domain and return URL in the Apple developer account.
- Terraform 1.11 or later. Store state in an access controlled, encrypted backend. State and plans can contain sensitive material even when outputs are marked sensitive.

## Configure

Supply these variables through your secret manager or an untracked protected variable file. Never put credentials in the repository.

| Variable | Value |
|---|---|
| `site_origin` | Public HTTPS origin, without a trailing slash |
| `allowed_emails` | List of verified email addresses of selected testers |
| `google_client_id`, `google_client_secret` | Google web client credentials |
| `apple_services_id`, `apple_team_id`, `apple_key_id`, `apple_private_key` | Apple web sign-in credentials |
| `mail_from` | Verified sender address |
| `secret_revision` | Start at 1; increment when changing social secrets or the allowlist |

In the dedicated tenant, import the existing verification template before planning if it already exists:

```sh
terraform -chdir=deploy/identity-managed init
terraform -chdir=deploy/identity-managed import auth0_email_template.verify verify_email
terraform -chdir=deploy/identity-managed plan
```

The branding resource changes tenant-wide defaults. Use a dedicated tenant and import existing managed resources if required. The logo is served from the HTTPS site. Review the plan and tenant scope before applying. Configure the application using the resulting client ID and secret from the secret manager. Set `OIDC_ISSUER=https://TENANT_DOMAIN/`, `OIDC_PROVIDER_MODE=auth0`, `OIDC_REDIRECT_URI=PUBLIC_ORIGIN/auth/callback`, `OIDC_EMAIL_CONNECTION=RavenGate-Email`, `OIDC_GOOGLE_CONNECTION=RavenGate-Google`, `OIDC_APPLE_CONNECTION=RavenGate-Apple`, `BETA_REGISTRATION_ENABLED=true` and `BETA_ALLOWED_EMAILS` to the same comma separated list. Set `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` from the web client. Keep the application secret out of browser configuration.

The email verification link returns to the login page. Sign in again after verification. Apple private relay addresses must be included in the tester list exactly as asserted by the provider. An email and a social login with the same address can have different provider subjects and therefore distinct application identities.

## Verify before inviting testers

Use a selected test address to register, receive and follow the verification email, sign in, sign out, and sign in with Google and Apple. Check that an unverified address and an unlisted address cannot access the application. Test each social provider with its own registered credentials. Check mail delivery and the public callback on the actual host. Terraform validation alone does not exercise live services.

## Maintenance

Update both the application allowlist and Terraform's `allowed_emails` when changing testers. Increment `secret_revision` to update the action secrets. Revoking an address in the application prevents its existing sessions from being accepted on the next request. Keep the tenant's own account deletion and retention settings aligned with the project's privacy inventory. Provider actions append to existing triggers, so inspect existing actions before deploying into a tenant with other applications.
