terraform {
  required_version = ">= 1.11.0, < 2.0.0"
  required_providers {
    auth0 = {
      source  = "auth0/auth0"
      version = "= 1.64.0"
    }
  }
}

# Set AUTH0_DOMAIN, AUTH0_CLIENT_ID and AUTH0_CLIENT_SECRET for a dedicated
# Management API application in the target tenant.
provider "auth0" {}
