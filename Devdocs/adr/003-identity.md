# ADR 003 — Identity provider for the selected tester beta

## Decision

Use an OIDC confidential web client with an external identity provider. The hosted setup targets a dedicated Auth0 tenant; the isolated local environment uses Keycloak and a local mail catcher. The application owns its tester allowlist and verifies signed tokens independently. Provider configuration remains replaceable through OIDC discovery and the provider routing settings.

## Selection

| Criterion | Auth0 | Keycloak |
|---|---|---|
| Managed hosting and operation | Managed tenant; account and plan required | Self-hosted operation or separate hosting required |
| Email registration and verification | Database connection and verification email template | Realm registration and email verification |
| Apple and Google | Social connections using the owner's provider credentials | Identity brokering using the owner's provider credentials |
| Local isolated testing | Hosted tenant needed for full provider behaviour | Local realm and mail catcher available |
| Deployment reproducibility | Terraform configuration for application, connections, email template and tester restrictions | Versioned local realm generation |

The requested managed service and three login methods favour Auth0 for the hosted beta. Keycloak supplies the local integration environment. This selection does not establish live tenant availability or complete the provider's external account setup.

## Security and operations

Use the authorization code flow with PKCE, state and nonce. Require verified email and an exact allowlist match at the application. The managed configuration also restricts registration and login for the RavenGate client. Use stable issuer and subject for identity, and retain no provider tokens in the application session. Configure production mail delivery and dedicated social credentials. Review the [identity contract](../../specs/003-beta-launch/contracts/identity.md) and [privacy inventory](011-privacy.md) before collecting tester data.

References include [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html), [Auth0 authorization code flow](https://auth0.com/docs/get-started/authentication-and-authorization-flow/authorization-code-flow/add-login-auth-code-flow), and [Auth0 connection setup](https://auth0.com/docs/connections).
