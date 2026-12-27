<?php

declare(strict_types=1);

if ($argc !== 7) {
    fwrite(STDERR, "Expected host, root, FPM socket, certificate, key and output path.\n");
    exit(1);
}
[, $host, $root, $socket, $cert, $key, $output] = $argv;
$path = static fn (string $value): bool => preg_match('~^/[A-Za-z0-9_./-]+$~D', $value) === 1
    && ! in_array('..', explode('/', $value), true);
if (preg_match('/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/Di', $host) !== 1
    || ! $path($root) || ! $path($cert) || ! $path($key)
    || ! ((str_starts_with($socket, 'unix:') && $path(substr($socket, 5)))
        || preg_match('/^127\.0\.0\.1:[1-9][0-9]{0,4}$/D', $socket) === 1)) {
    fwrite(STDERR, "Invalid host or path. Use absolute paths without spaces or shell characters.\n");
    exit(1);
}
$template = file_get_contents(__DIR__.'/nginx.conf.template');
$config = strtr($template, [
    '__BETA_HOST__' => $host, '__BETA_ROOT__' => rtrim($root, '/'),
    '__PHP_FPM_SOCKET__' => $socket, '__TLS_CERT__' => $cert, '__TLS_KEY__' => $key,
]);
$file = @fopen($output, 'x');
if ($file === false) {
    fwrite(STDERR, "Output already exists or cannot be created. Choose a new output path.\n");
    exit(1);
}
fwrite($file, $config);
fclose($file);
echo "Nginx configuration written. Review it and run nginx -t before enabling it.\n";
