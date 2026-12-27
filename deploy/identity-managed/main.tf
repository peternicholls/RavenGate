resource "auth0_client" "web" {
  name                = "RavenGate Beta Web"
  app_type            = "regular_web"
  is_first_party      = true
  callbacks           = ["${var.site_origin}/auth/callback"]
  allowed_logout_urls = ["${var.site_origin}/login"]
  grant_types         = ["authorization_code"]
  jwt_configuration {
    alg = "RS256"
  }
}

resource "auth0_client_credentials" "web" {
  client_id             = auth0_client.web.id
  authentication_method = "client_secret_basic"
}

resource "auth0_connection" "email" {
  name     = "RavenGate-Email"
  strategy = "auth0"
  options {
    disable_signup         = false
    password_policy        = "good"
    brute_force_protection = true
    requires_username      = false
    strategy_version       = 2
  }
}

resource "auth0_connection" "google" {
  name                             = "RavenGate-Google"
  strategy                         = "google-oauth2"
  options_client_secret_wo         = var.google_client_secret
  options_client_secret_wo_version = var.secret_revision
  options {
    client_id = var.google_client_id
    scopes    = ["email", "profile"]
  }
}

resource "auth0_connection" "apple" {
  name                             = "RavenGate-Apple"
  strategy                         = "apple"
  options_client_secret_wo         = var.apple_private_key
  options_client_secret_wo_version = var.secret_revision
  options {
    client_id = var.apple_services_id
    team_id   = var.apple_team_id
    key_id    = var.apple_key_id
    scopes    = ["email", "name"]
  }
}

resource "auth0_connection_client" "web" {
  for_each = {
    email  = auth0_connection.email.id
    google = auth0_connection.google.id
    apple  = auth0_connection.apple.id
  }
  client_id     = auth0_client.web.id
  connection_id = each.value
}

resource "auth0_email_template" "verify" {
  template                  = "verify_email"
  enabled                   = true
  syntax                    = "liquid"
  from                      = var.mail_from
  subject                   = "Verify your RavenGate email"
  body                      = "<p>Verify your email to use RavenGate Beta.</p><p><a href=\"{{ url }}\">Verify email</a></p><p>After verification, sign in to continue.</p>"
  result_url                = "${var.site_origin}/login?verified=1"
  include_email_in_redirect = false
  url_lifetime_in_seconds   = 3600
}

resource "auth0_action" "registration" {
  name    = "RavenGate selected tester registration"
  runtime = "node22"
  deploy  = true
  code    = file("${path.module}/registration.js")
  supported_triggers {
    id      = "pre-user-registration"
    version = "v2"
  }
  secrets_wo {
    name  = "ALLOWED_EMAILS"
    value = jsonencode([for email in var.allowed_emails : lower(trimspace(email))])
  }
  secrets_wo {
    name  = "CLIENT_ID"
    value = auth0_client.web.id
  }
  secrets_wo_version = var.secret_revision
}

resource "auth0_trigger_action" "registration" {
  trigger   = "pre-user-registration"
  action_id = auth0_action.registration.id
}

resource "auth0_action" "login" {
  name    = "RavenGate selected tester login"
  runtime = "node22"
  deploy  = true
  code    = file("${path.module}/login.js")
  supported_triggers {
    id      = "post-login"
    version = "v3"
  }
  secrets_wo {
    name  = "ALLOWED_EMAILS"
    value = jsonencode([for email in var.allowed_emails : lower(trimspace(email))])
  }
  secrets_wo {
    name  = "CLIENT_ID"
    value = auth0_client.web.id
  }
  secrets_wo_version = var.secret_revision
}

resource "auth0_trigger_action" "login" {
  trigger   = "post-login"
  action_id = auth0_action.login.id
}


# Tenant-wide settings for a dedicated RavenGate beta tenant.
resource "auth0_branding" "beta" {
  logo_url    = "${var.site_origin}/mark.svg"
  favicon_url = "${var.site_origin}/mark.svg"
  colors {
    primary         = "#BE401F"
    page_background = "#F7FAFC"
  }
}
