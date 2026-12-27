mock_provider "auth0" {}

override_resource {
  target          = auth0_client.web
  override_during = plan
  values = {
    id = "synthetic-web-client"
  }
}

variables {
  site_origin          = "https://beta.example.test"
  allowed_emails       = ["tester@example.test"]
  google_client_id     = "synthetic-google"
  google_client_secret = "synthetic-google-secret"
  apple_services_id    = "synthetic-apple"
  apple_team_id        = "synthetic-team"
  apple_key_id         = "synthetic-key"
  apple_private_key    = "synthetic-private-key"
  mail_from            = "verify@example.test"
}

run "beta_configuration" {
  command = plan

  assert {
    condition     = contains(auth0_client.web.callbacks, "https://beta.example.test/auth/callback")
    error_message = "The web client must use the exact HTTPS callback."
  }
  assert {
    condition     = auth0_client.web.app_type == "regular_web" && auth0_client_credentials.web.authentication_method == "client_secret_basic" && toset(auth0_client.web.grant_types) == toset(["authorization_code"]) && auth0_client.web.jwt_configuration[0].alg == "RS256"
    error_message = "The client must use confidential code flow and RS256."
  }
  assert {
    condition     = auth0_connection.email.strategy == "auth0" && auth0_connection.email.options[0].disable_signup == false && auth0_connection.google.strategy == "google-oauth2" && auth0_connection.apple.strategy == "apple"
    error_message = "Email registration and both social connections must be configured."
  }
  assert {
    condition     = length(auth0_connection_client.web) == 3 && auth0_connection_client.web["email"].client_id == auth0_client.web.id && auth0_connection_client.web["google"].client_id == auth0_client.web.id && auth0_connection_client.web["apple"].client_id == auth0_client.web.id
    error_message = "All three connections must be enabled for the web client."
  }
  assert {
    condition     = auth0_email_template.verify.enabled && auth0_email_template.verify.template == "verify_email" && auth0_email_template.verify.result_url == "https://beta.example.test/login?verified=1" && auth0_email_template.verify.include_email_in_redirect == false && strcontains(auth0_email_template.verify.body, "{{ url }}")
    error_message = "Verification must use the issuer link and omit email from the redirect."
  }
  assert {
    condition     = auth0_trigger_action.registration.trigger == "pre-user-registration" && auth0_trigger_action.login.trigger == "post-login" && auth0_action.registration.deploy && auth0_action.login.deploy
    error_message = "Both selected tester actions must be deployed and bound."
  }
  assert {
    condition     = strcontains(auth0_action.registration.code, "api.access.deny") && strcontains(auth0_action.login.code, "api.access.deny") && strcontains(auth0_action.registration.code, "ALLOWED_EMAILS") && strcontains(auth0_action.login.code, "ALLOWED_EMAILS")
    error_message = "Both actions must enforce the selected tester list."
  }
}

run "reject_insecure_origin" {
  command = plan
  variables {
    site_origin = "http://beta.example.test"
  }
  expect_failures = [var.site_origin]
}

run "reject_empty_testers" {
  command = plan
  variables {
    allowed_emails = []
  }
  expect_failures = [var.allowed_emails]
}
