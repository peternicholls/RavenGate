#!/usr/bin/env python3
"""Render synthetic Keycloak realms from a private local environment file."""
import json
import sys
from pathlib import Path

state = Path(sys.argv[1])
values = dict(line.split("=", 1) for line in (state / "local.env").read_text().splitlines() if "=" in line)
smoke_emails = ["beta-smoke@example.test"] + [f"beta-smoke-{n:03d}@example.test" for n in range(1, 101)]
allowed = [
    "beta-sender@example.test", "beta-receiver@example.test", "beta-register@example.test",
    "beta-owner-register@example.test",
    "beta-google@example.test", "beta-apple@example.test", *smoke_emails,
]
if values.get("BETA_ALLOWED_EMAILS") != ",".join(allowed):
    env_file = state / "local.env"
    lines = [line for line in env_file.read_text().splitlines() if not line.startswith("BETA_ALLOWED_EMAILS=")]
    env_file.write_text("\n".join([*lines, "BETA_ALLOWED_EMAILS=" + ",".join(allowed)]) + "\n")
    env_file.chmod(0o600)
public_url = values.get("BETA_PUBLIC_URL", "https://localhost:9443")
mailpit_url = values.get("BETA_MAILPIT_URL", "http://127.0.0.1:8025")
base = public_url + "/identity"
realm_dir = state / "realm"
realm_dir.mkdir(exist_ok=True)
realm_dir.chmod(0o755)


def write_realm(name, data):
    path = realm_dir / f"{name}-realm.json"
    path.write_text(json.dumps(data, indent=2) + "\n")
    # The container's unprivileged Keycloak process needs to read this bind mount.
    # The enclosing host state directory is private (0700).
    path.chmod(0o644)


def client(client_id, secret, redirects):
    return {
        "clientId": client_id,
        "enabled": True,
        "protocol": "openid-connect",
        "publicClient": False,
        "secret": secret,
        "standardFlowEnabled": True,
        "directAccessGrantsEnabled": False,
        "implicitFlowEnabled": False,
        "serviceAccountsEnabled": False,
        "redirectUris": redirects,
        "attributes": {"pkce.code.challenge.method": "S256"},
        "defaultClientScopes": ["basic", "web-origins", "acr", "roles", "profile", "email"],
    }


providers = []
social_clients = []
social_users = []
for provider in ("google", "apple"):
    secret = values["LOCAL_BROKER_SECRET"]
    endpoint = f"{base}/realms/social/protocol/openid-connect"
    internal = "http://keycloak:8080/identity/realms/social/protocol/openid-connect"
    providers.append({
        "alias": provider,
        "providerId": "oidc",
        "displayName": provider.title() + " simulation",
        "enabled": True,
        "trustEmail": True,
        "storeToken": False,
        "config": {
            "clientId": f"local-{provider}",
            "clientSecret": secret,
            "clientAuthMethod": "client_secret_post",
            "authorizationUrl": f"{endpoint}/auth",
            "tokenUrl": f"{internal}/token",
            "userInfoUrl": f"{internal}/userinfo",
            "jwksUrl": f"{internal}/certs",
            "issuer": f"{base}/realms/social",
            "validateSignature": "true",
            "useJwksUrl": "true",
            "pkceEnabled": "true",
            "pkceMethod": "S256",
            "defaultScope": "openid profile email",
            "syncMode": "IMPORT",
        },
    })
    social_clients.append(client(
        f"local-{provider}", secret,
        [f"{base}/realms/ravengate/broker/{provider}/endpoint"],
    ))
    email = f"beta-{provider}@example.test"
    social_users.append({
        "username": email,
        "email": email,
        "firstName": "Beta",
        "lastName": provider.title(),
        "enabled": True,
        "emailVerified": True,
        "credentials": [{"type": "password", "value": values["LOCAL_SOCIAL_PASSWORD"], "temporary": False}],
    })

email_users = []
for role in ("sender", "receiver"):
    email = f"beta-{role}@example.test"
    email_users.append({
        "username": email,
        "email": email,
        "firstName": "Beta",
        "lastName": role.title(),
        "enabled": True,
        "emailVerified": True,
        "credentials": [{"type": "password", "value": values["LOCAL_TEST_PASSWORD"], "temporary": False}],
    })

write_realm("ravengate", {
    "realm": "ravengate",
    "displayName": "RavenGate",
    "loginTheme": "ravengate",
    "enabled": True,
    "sslRequired": "none",
    "registrationAllowed": True,
    "registrationEmailAsUsername": True,
    "loginWithEmailAllowed": True,
    "duplicateEmailsAllowed": False,
    "resetPasswordAllowed": True,
    "verifyEmail": True,
    "bruteForceProtected": True,
    "ssoSessionMaxLifespan": 28800,
    "clients": [client("ravengate-web", values["OIDC_CLIENT_SECRET"], [f"{base.removesuffix('/identity')}/auth/callback"])],
    "identityProviders": providers,
    "users": email_users,
    "smtpServer": {
        "host": "mailpit",
        "port": "1025",
        "from": "no-reply@example.test",
        "fromDisplayName": "RavenGate local beta",
        "ssl": "false",
        "starttls": "false",
        "auth": "false",
    },
})
write_realm("social", {
    "realm": "social",
    "displayName": "RavenGate · Test provider",
    "loginTheme": "ravengate",
    "enabled": True,
    "sslRequired": "none",
    "registrationAllowed": False,
    "bruteForceProtected": True,
    "clients": social_clients,
    "users": social_users,
})

accounts = {
    "site": public_url,
    "mailpit": mailpit_url,
    "email": {role: {"email": f"beta-{role}@example.test", "password": values["LOCAL_TEST_PASSWORD"]}
              for role in ("sender", "receiver")},
    "registration_email": "beta-owner-register@example.test",
    "smoke_emails": smoke_emails,
    "simulated_providers": {
        provider: {"email": f"beta-{provider}@example.test", "password": values["LOCAL_SOCIAL_PASSWORD"]}
        for provider in ("google", "apple")
    },
}
account_file = state / "accounts.json"
account_file.write_text(json.dumps(accounts, indent=2) + "\n")
account_file.chmod(0o600)
smoke_file = state / "smoke-credentials.json"
smoke_file.write_text(json.dumps({
    "password": values["LOCAL_TEST_PASSWORD"],
    "keycloak_admin": {"username": "beta-local-admin", "password": values["KEYCLOAK_ADMIN_PASSWORD"]},
}, indent=2) + "\n")
smoke_file.chmod(0o600)
