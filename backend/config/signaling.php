<?php

$protocolPath = base_path('../shared/signaling-protocol.json');

if (! is_file($protocolPath)) {
    throw new RuntimeException('The shared signaling protocol file is missing.');
}

return [

    /*
    | Limits, message types, refusal categories and timings. The browser client
    | reads the same file, so change values there and nowhere else.
    */
    'protocol' => json_decode((string) file_get_contents($protocolPath), true, 32, JSON_THROW_ON_ERROR),

    // PHP workers on this host (W), and those kept free for ordinary requests (R).
    'workers' => (int) env('SIGNALING_WORKERS', 8),
    'reserved_workers' => (int) env('SIGNALING_RESERVED_WORKERS', 2),

    // The longest time the host lets one request run, in seconds.
    'request_limit_seconds' => (int) env('SIGNALING_REQUEST_LIMIT', 60),

    // Key for the protected hashes. It must never be stored in the database.
    'hash_key' => env('SIGNALING_HASH_KEY'),

    // Test principals work only in the testing and acceptance environments.
    'test_principals' => [
        'enabled' => (bool) env('SIGNALING_TEST_PRINCIPALS', false),
        'key' => env('SIGNALING_TEST_PRINCIPAL_KEY'),
        'environments' => ['testing', 'acceptance'],
    ],

];
