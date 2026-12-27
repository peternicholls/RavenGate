#!/usr/bin/env python3
"""Apply the local broker PKCE settings to an already imported synthetic realm."""
import json
import ssl
import sys
import urllib.parse
import urllib.request
from pathlib import Path

state = Path(sys.argv[1])
values = dict(line.split("=", 1) for line in (state / "local.env").read_text().splitlines() if "=" in line)
context = ssl.create_default_context(cafile=str(state / "tls/ca.pem"))
base = values.get("BETA_PUBLIC_URL", "https://localhost:9443") + "/identity"


if base not in ("https://localhost:9443/identity", "https://127.0.0.1:9543/identity"):
    raise SystemExit("Only isolated loopback test issuers are allowed.")
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context))

def request(url, data=None, token=None, method=None, form=False):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        data = (urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with opener.open(req, timeout=20) as response:
        body = response.read()
        return json.loads(body) if body else None


token = request(
    f"{base}/realms/master/protocol/openid-connect/token",
    {"grant_type": "password", "client_id": "admin-cli", "username": "beta-local-admin",
     "password": values["KEYCLOAK_ADMIN_PASSWORD"]},
    form=True,
)["access_token"]
for provider in ("google", "apple"):
    url = f"{base}/admin/realms/ravengate/identity-provider/instances/{provider}"
    instance = request(url, token=token)
    instance["displayName"] = provider.title() + " simulation"
    instance["config"].update({
        "clientSecret": values["LOCAL_BROKER_SECRET"], "pkceEnabled": "true", "pkceMethod": "S256",
    })
    request(url, instance, token, method="PUT")
for realm, clients in (("ravengate", ("ravengate-web",)), ("social", ("local-google", "local-apple"))):
    admin = f"{base}/admin/realms/{realm}"
    # Dev-only realm. Make clear that no real account or real names are needed.
    request(admin, {
        "displayName": "RavenGate" if realm == "ravengate" else "RavenGate · Test provider",
        "loginTheme": "ravengate",
    }, token, method="PUT")
    if realm == "ravengate":
        profile = request(f"{admin}/users/profile", token=token)
        for attribute in profile["attributes"]:
            if attribute["name"] in ("firstName", "lastName"):
                attribute.pop("required", None)
                attribute["permissions"] = {"view": ["admin"], "edit": ["admin"]}
        request(f"{admin}/users/profile", profile, token, method="PUT")
    scopes = request(f"{admin}/client-scopes", token=token)
    basic = next(scope["id"] for scope in scopes if scope["name"] == "basic")
    for client in clients:
        matches = request(f"{admin}/clients?clientId={client}", token=token)
        if len(matches) != 1:
            raise RuntimeError("Expected exactly one local client")
        request(f"{admin}/clients/{matches[0]['id']}/default-client-scopes/{basic}", token=token, method="PUT")
print("Local synthetic brokers and client scopes configured.")
