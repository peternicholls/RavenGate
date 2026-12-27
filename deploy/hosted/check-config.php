<?php

// Run from the installed package root. Never print configuration values.
declare(strict_types=1);

if (PHP_VERSION_ID < 80401 || PHP_VERSION_ID >= 90000) {
    fwrite(STDERR, "The locked production dependencies require PHP 8.4.1 or later in the 8.x series.\n");
    exit(1);
}
$root = dirname(__DIR__, 2);
require $root.'/backend/vendor/autoload.php';
$app = require $root.'/backend/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$problems = [];
$validHttps = static function (mixed $value): bool {
    if (! is_string($value)) {
        return false;
    }
    $url = parse_url($value);

    return is_array($url) && ($url['scheme'] ?? '') === 'https'
        && isset($url['host']) && ! isset($url['user']) && ! isset($url['pass'])
        && ! isset($url['query']) && ! isset($url['fragment']);
};
$url = config('app.url');
$issuer = config('identity.issuer');
$redirect = config('identity.redirect_uri');
$allowLocal = in_array('--allow-local', $argv, true);
if (! $app->environment('production') || config('app.debug')) {
    $problems[] = 'APP_ENV must be production and APP_DEBUG must be false.';
}
if (! $validHttps($url) || ! $validHttps($issuer) || ! $validHttps($redirect)
    || ! in_array(parse_url((string) $url, PHP_URL_PATH), [null, '', '/'], true)
    || $redirect !== rtrim((string) $url, '/').'/auth/callback') {
    $problems[] = 'Set HTTPS application and issuer URLs and the matching callback.';
}
$local = static function (mixed $value): bool {
    $host = strtolower(rtrim((string) parse_url((string) $value, PHP_URL_HOST), '.'));

    return in_array($host, ['localhost', '[::1]', 'beta.example.com', 'your_tenant'], true)
        || str_ends_with($host, '.localhost') || str_starts_with($host, '127.');
};
if (! $allowLocal && ($local($url) || $local($issuer))) {
    $problems[] = 'Replace example and local URLs with the hosted URLs.';
}
if (! in_array(config('identity.mode'), ['auth0', 'keycloak'], true)
    || ! is_string(config('identity.client_id')) || config('identity.client_id') === ''
    || ! is_string(config('identity.client_secret')) || config('identity.client_secret') === '') {
    $problems[] = 'Configure the OIDC client and provider mode.';
}
if (config('identity.local_http') || config('signaling.test_principals.enabled')) {
    $problems[] = 'Disable local HTTP and test principals.';
}
$oidc = $app->make(App\Identity\OidcClient::class);
foreach (['email', 'register', 'apple', 'google'] as $method) {
    if (! $oidc->supports($method)) {
        $problems[] = 'Configure email registration, Apple and Google sign-in.';
        break;
    }
}
$allowed = config('identity.allowed_emails');
if (! is_array($allowed) || $allowed === []
    || array_filter($allowed, static fn ($email) => ! filter_var($email, FILTER_VALIDATE_EMAIL))) {
    $problems[] = 'Configure at least one valid selected tester email.';
}
if (config('session.lifetime') < 1 || config('session.lifetime') > 480) {
    $problems[] = 'Session inactivity must be between 1 and 480 minutes.';
}
if (! config('identity.registration')) {
    $problems[] = 'Enable registration for the beta.';
}
if (config('session.driver') !== 'database' || ! config('session.encrypt') || ! config('session.secure')) {
    $problems[] = 'Use encrypted, secure database sessions.';
}
if (config('session.same_site') !== 'lax') {
    $problems[] = 'Use SESSION_SAME_SITE=lax for the sign-in provider’s cross-site return.';
}
$appKey = config('app.key');
$rawKey = is_string($appKey) && str_starts_with($appKey, 'base64:')
    ? base64_decode(substr($appKey, 7), true) : $appKey;
if (! is_string($rawKey) || ! Illuminate\Encryption\Encrypter::supported($rawKey, (string) config('app.cipher'))) {
    $problems[] = 'APP_KEY is invalid for the configured Laravel cipher. Use a valid key from the host secret manager.';
} else {
    try {
        // Bootstrap any previous keys as well, before applying migrations.
        $app->make('encrypter');
    } catch (Throwable) {
        $problems[] = 'Laravel could not initialise session encryption. Check current and previous key settings.';
    }
}
if (strlen((string) config('signaling.hash_key')) < 32
    || in_array(config('signaling.hash_key'), [$appKey, $rawKey], true)) {
    $problems[] = 'Configure independent application and signaling keys.';
}
if (! in_array(config('database.default'), ['mariadb', 'mysql'], true)) {
    $problems[] = 'Use a transactional MariaDB or MySQL database.';
}
if ($problems !== []) {
    foreach ($problems as $problem) {
        fwrite(STDERR, $problem."\n");
    }
    exit(1);
}
if (in_array('--issuer', $argv, true)) {
    try {
        // Use the same HTTPS discovery and endpoint-origin checks as a real
        // login. No authorization request is sent and no user is signed in.
        $oidc->authorizationUrl('email', 'preflight', 'preflight', 'preflight');
    } catch (Throwable) {
        fwrite(STDERR, "OIDC discovery failed. Check issuer URL, certificate and endpoint origins.\n");
        exit(1);
    }
    echo "OIDC discovery and endpoint origins verified.\n";
    exit(0);
}
if (in_array('--schema', $argv, true)) {
    try {
        $migrator = $app->make('migrator');
        $repository = $migrator->getRepository();
        if (! $repository->repositoryExists()) {
            throw new RuntimeException('Migration repository is missing.');
        }
        $files = $migrator->getMigrationFiles(database_path('migrations'));
        if (array_diff(array_keys($files), $repository->getRan()) !== []) {
            throw new RuntimeException('Pending migrations remain.');
        }
        $schema = $app['db']->connection()->getSchemaBuilder();
        $required = [
            'sessions' => ['id', 'payload', 'last_activity', 'purge_at'],
            'cache' => ['key', 'value', 'expiration'],
            'cache_locks' => ['key', 'owner', 'expiration'],
            'signal_principals' => ['id', 'identity_hash', 'last_seen_at'],
            'signal_shares' => ['id', 'owner_id', 'code_hash', 'status', 'expires_at', 'next_position',
                'negotiation', 'negotiation_position', 'offer_accepted', 'answer_accepted', 'active_transfer_negotiation', 'completed_negotiation',
                'sender_confirmed', 'receiver_confirmed', 'approved_participant_id', 'locked_at', 'failures_counted_from', 'created_at',
                'tailnet', 'sas_failures', 'failed_negotiation', 'failed_participant_id', 'sas_deadline'],
            'signal_participants' => ['id', 'share_id', 'principal_id', 'role', 'request_status', 'request_id',
                'candidates_used', 'email'],
            'signal_sessions' => ['id', 'participant_id', 'principal_id', 'status', 'end_reason', 'start_position',
                'last_position', 'sent_position', 'applied_position', 'negotiation_used', 'trimmed_position', 'last_contact_at',
                'present_until', 'direct_negotiation', 'opening_window_at', 'stream_openings', 'last_method'],
            'signal_connections' => ['token', 'session_id', 'method', 'status', 'expires_at'],
            'signal_claims' => ['session_id', 'claim_token', 'expires_at'],
            'signal_capacity' => ['id'],
            'signal_messages' => ['share_id', 'position', 'previous_position', 'negotiation', 'recipient_session_id', 'kind',
                'body', 'accepted_at'],
            'signal_message_ids' => ['participant_id', 'msg_id', 'session_id', 'accepted_at', 'result'],
            'signal_join_throttles' => ['id', 'share_hash', 'address_hash', 'consecutive_failures', 'blocked_until', 'last_attempt_at'],
            'signal_join_attempts' => ['id', 'share_hash', 'address_hash', 'attempted_at', 'failed'],
            'signal_events' => ['id', 'event', 'reason', 'method', 'share_hash', 'occurred_at'],
        ];
        if (! $app['db']->table('signal_capacity')->where('id', 1)->exists()) {
            throw new RuntimeException('Missing signaling capacity lock row.');
        }
        foreach ($required as $table => $columns) {
            if (! $schema->hasTable($table) || array_diff($columns, $schema->getColumnListing($table)) !== []) {
                throw new RuntimeException('Required schema is incomplete.');
            }
        }
    } catch (Throwable) {
        fwrite(STDERR, "Database migrations or required schema are incomplete. Run the installer after backing up the database.\n");
        exit(1);
    }
    echo "Database migrations and required schema verified.\n";
    exit(0);
}
if (in_array('--url', $argv, true)) {
    echo rtrim($url, '/');
} else {
    echo "Hosted configuration checks passed.\n";
}
