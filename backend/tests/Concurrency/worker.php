<?php

/*
| Runs one request in its own PHP process, as a server worker would. Reads the request from standard
| input, reports that it is ready, waits for the shared start time, then writes the status line and body.
*/

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;

require __DIR__.'/../../vendor/autoload.php';

$app = require __DIR__.'/../../bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();

if ($app['config']['database.connections.mariadb.database'] !== getenv('SIGNALING_DISPOSABLE_DATABASE')) {
    fwrite(STDERR, "The database is not marked as disposable.\n");
    exit(1);
}

$app['db']->connection()->getPdo();
$job = json_decode((string) fgets(STDIN), true, 32, JSON_THROW_ON_ERROR);
echo "READY\n";
$start = (float) trim((string) fgets(STDIN));

$server = ['HTTPS' => 'on', 'REMOTE_ADDR' => $job['address'] ?? '127.0.0.1', 'CONTENT_TYPE' => 'application/json'];
foreach ($job['headers'] as $name => $value) {
    $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
}
$request = Request::create('https://localhost'.$job['path'], $job['method'], [], [], [], $server, $job['body'] ?? '');

while (($left = $start - microtime(true)) > 0) {
    usleep((int) min(1000, $left * 1_000_000));
}

$request->server->set('REQUEST_TIME_FLOAT', microtime(true));
$response = $kernel->handle($request);
echo json_encode(['status' => $response->getStatusCode()])."\n";
flush();
$response->sendContent();
flush();
$kernel->terminate($request, $response);
