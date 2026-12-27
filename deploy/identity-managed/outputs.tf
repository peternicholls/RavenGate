output "client_id" {
  value = auth0_client.web.id
}
output "client_secret" {
  value     = auth0_client_credentials.web.client_secret
  sensitive = true
}
output "email_connection" {
  value = auth0_connection.email.name
}
output "google_connection" {
  value = auth0_connection.google.name
}
output "apple_connection" {
  value = auth0_connection.apple.name
}
