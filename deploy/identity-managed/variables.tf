variable "site_origin" {
  type        = string
  description = "Public HTTPS origin without a trailing slash."
  validation {
    condition     = can(regex("^https://[A-Za-z0-9.-]+(:[0-9]+)?$", var.site_origin))
    error_message = "Use an HTTPS origin without a path or trailing slash."
  }
}

variable "allowed_emails" {
  type        = list(string)
  sensitive   = true
  description = "Verified email addresses of selected beta testers."
  validation {
    condition     = length(var.allowed_emails) > 0
    error_message = "Provide at least one selected tester."
  }
}

variable "google_client_id" {
  type = string
}
variable "google_client_secret" {
  type      = string
  sensitive = true
}
variable "apple_services_id" {
  type = string
}
variable "apple_team_id" {
  type = string
}
variable "apple_key_id" {
  type = string
}
variable "apple_private_key" {
  type      = string
  sensitive = true
}
variable "secret_revision" {
  type        = number
  default     = 1
  description = "Increment when rotating social credentials or the tester list."
}
variable "mail_from" {
  type        = string
  description = "Verified sender address configured with the tenant email provider."
}
