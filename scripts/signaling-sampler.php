<?php

/*
| Runs inside the acceptance application container. Five times a second it prints how many PHP workers
| are busy and how many connections are held, including those still closing.
*/

/** Asks PHP-FPM for its status on a separate listener, which does not use one of the counted workers. */
function busy(): int
{
    $pair = fn (string $name, string $value) => chr(strlen($name)).chr(strlen($value)).$name.$value;
    $record = fn (int $type, string $body) => pack('CCnnCC', 1, $type, 1, strlen($body), 0, 0).$body;
    $parameters = $pair('REQUEST_METHOD', 'GET').$pair('SCRIPT_NAME', '/status').$pair('SCRIPT_FILENAME', '/status').$pair('QUERY_STRING', 'json');

    $socket = fsockopen('127.0.0.1', 9001, $code, $message, 1) ?: exit(1);
    fwrite($socket, $record(1, pack('nCx5', 1, 0)).$record(4, $parameters).$record(4, '').$record(5, ''));
    $answer = stream_get_contents($socket);
    fclose($socket);

    return preg_match('/"active processes":(\d+)/', $answer, $found) === 1 ? (int) $found[1] : exit(1);
}

$database = new PDO('mysql:host='.getenv('DB_HOST').';dbname='.getenv('DB_DATABASE'), getenv('DB_USERNAME'), getenv('DB_PASSWORD'));

while (true) {
    $held = (int) $database->query('select count(*) from signal_connections')->fetchColumn();
    echo json_encode(['time' => microtime(true), 'busy' => busy(), 'held' => $held]), "\n";
    flush();
    usleep(200_000);
}
