# Beta identity contract

The application uses an OpenID Connect confidential web client. The issuer owns registration, password recovery, verification email delivery and social authentication. The application accepts a verified email only when it appears on the selected tester list.

## Browser routes

| Route | Result |
|---|---|
| GET /api/session | JSON with `user` (null or `{id,email,expiresAt} (expiry in epoch milliseconds)`), `csrf`, `providers` (available names from email, apple and google), and `registration` |
| GET /auth/login/email | Start email login |
| GET /auth/login/register | Start email registration when enabled |
| GET /auth/login/apple | Start Apple login when configured |
| GET /auth/login/google | Start Google login when configured |
| GET /auth/callback | Consume the browser's pending transaction; redirect to /app on success |
| POST /api/logout | Invalidate the application session and return 204; requires Laravel CSRF token in `X-CSRF-TOKEN` |

Responses containing session information or redirects use no-store. The callback redirects to /login with an `error` of `unavailable`, `denied`, `unverified` or `failed` on failure. The Auth0 verification template returns users to /login?verified=1 so they can sign in after following the email link. No return URL is accepted from the browser.

## Identity checks

The client discovers endpoints from the configured issuer and restricts them to its HTTPS origin. Authorization uses a fresh state, nonce and S256 PKCE challenge. The encrypted server session holds the verifier and transaction for up to ten minutes. A callback consumes the transaction before exchanging its code. The token endpoint requires the confidential client's HTTP Basic credentials.

The application verifies RS256 signatures against the issuer's JWKS using OpenSSL. It checks issuer, audience, authorized party, nonce, timestamps, recent authentication, subject and verified email. It rejects unknown keys, weak RSA keys, missing claims and unlisted addresses. A session contains the minimum issuer, subject, email and authentication times, rotates on login, expires within eight hours of authentication and rechecks the current allowlist on each request. The stable application ID is derived from issuer and subject. Share grants are separately scoped and bound to the current session.

Production requires encrypted database sessions and secure, HTTP-only SameSite cookies. The database handler omits IP addresses and user agents. Logout invalidates the application session and its bound grants. The identity provider may retain its own SSO session; each new authorization requests fresh authentication.

## Configuration

See [managed identity setup](../../../deploy/identity-managed/README.md) and [provider decision](../../../Devdocs/adr/003-identity.md). The local test issuer is isolated from the managed production tenant. Live social credentials and a working mail provider must be verified on the chosen public hostname.
