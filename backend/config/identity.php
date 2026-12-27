<?php

return [
    'issuer' => env('OIDC_ISSUER'),
    'client_id' => env('OIDC_CLIENT_ID'),
    'client_secret' => env('OIDC_CLIENT_SECRET'),
    'redirect_uri' => env('OIDC_REDIRECT_URI'),
    'mode' => env('OIDC_PROVIDER_MODE', 'auth0'),
    'email_connection' => env('OIDC_EMAIL_CONNECTION', 'Username-Password-Authentication'),
    'google_connection' => env('OIDC_GOOGLE_CONNECTION', 'google-oauth2'),
    'apple_connection' => env('OIDC_APPLE_CONNECTION', 'apple'),
    'allowed_emails' => array_values(array_filter(array_map(
        static fn (string $email): string => strtolower(trim($email)),
        explode(',', (string) env('BETA_ALLOWED_EMAILS', ''))
    ))),
    'registration' => (bool) env('BETA_REGISTRATION_ENABLED', false),
    'session_seconds' => 28800,
    // Only for an isolated local identity provider. Production always requires HTTPS.
    'local_http' => (bool) env('OIDC_LOCAL_HTTP', false),
];
