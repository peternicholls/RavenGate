<?php
declare(strict_types=1);

header('Cache-Control: no-store');
$state = '/tmp/raven-h1';
if (!is_dir($state)) mkdir($state, 0700, true);
function reply(int $status, array $body): never {
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($body, JSON_UNESCAPED_SLASHES);
    exit;
}
function safe_id(string $value): string {
    if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $value)) reply(400, ['error'=>'bad_id']);
    return $value;
}
function read_state(string $path, array $empty): array {
    if (!is_file($path)) return $empty;
    $fp = @fopen($path, 'r');
    if (!$fp) return $empty;
    if (!flock($fp, LOCK_SH)) { fclose($fp); return $empty; }
    $raw = stream_get_contents($fp);
    flock($fp, LOCK_UN); fclose($fp);
    $data = json_decode($raw ?: '', true);
    return is_array($data) ? $data : $empty;
}
function read_events(string $path): array { return read_state($path, ['seq'=>0,'events'=>[]]); }
function append_event(string $path, array $data): array {
    $fp = fopen($path, 'c+');
    if (!$fp || !flock($fp, LOCK_EX)) reply(500, ['error'=>'state_lock']);
    $raw = stream_get_contents($fp);
    $state = json_decode($raw ?: '', true);
    if (!is_array($state)) $state = ['seq'=>0,'events'=>[]];
    $state['seq']++;
    $event = ['id'=>$state['seq'],'at_ns'=>(string)($data['at_ns'] ?? ''),'msg_id'=>(string)($data['msg_id'] ?? '')];
    $state['events'][] = $event;
    if (count($state['events']) > 200) $state['events'] = array_slice($state['events'], -200);
    ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($state)); fflush($fp);
    flock($fp, LOCK_UN); fclose($fp);
    return $event;
}
function next_event(array $data, int $cursor): ?array {
    foreach (($data['events'] ?? []) as $event) if ((int)$event['id'] > $cursor) return $event;
    return null;
}
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
if ($path === '/health') reply(200, ['ok'=>true,'profile'=>'local-docker-h1','php'=>PHP_VERSION]);
if ($path === '/publish' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($body)) reply(400, ['error'=>'bad_json']);
    $sid = safe_id((string)($body['sid'] ?? ''));
    reply(200, append_event("$state/events-$sid.json", $body));
}
if ($path === '/poll') {
    $sid = safe_id((string)($_GET['sid'] ?? ''));
    $cursor = max(0, (int)($_GET['cursor'] ?? 0));
    $deadline = microtime(true) + min(10, max(1, (int)($_GET['wait'] ?? 8)));
    do {
        $data = read_events("$state/events-$sid.json");
        $first = $data['events'][0]['id'] ?? (($data['seq'] ?? 0) + 1);
        if ($cursor > 0 && $cursor < (int)$first - 1) reply(409, ['type'=>'resync','latest'=>$data['seq'] ?? 0]);
        $event = next_event($data, $cursor);
        if ($event) reply(200, ['type'=>'event','event'=>$event]);
        usleep(100000);
    } while (microtime(true) < $deadline);
    reply(200, ['type'=>'timeout']);
}
if ($path === '/sse') {
    $sid = safe_id((string)($_GET['sid'] ?? ''));
    $user = safe_id((string)($_GET['user'] ?? ''));
    $cursor = max(0, (int)($_GET['cursor'] ?? 0));
    $token = bin2hex(random_bytes(8));
    $streamsPath = "$state/streams.json";
    $fp = fopen($streamsPath, 'c+');
    if (!$fp || !flock($fp, LOCK_EX)) reply(500, ['error'=>'stream_lock']);
    $raw = stream_get_contents($fp); $streams = json_decode($raw ?: '', true);
    if (!is_array($streams)) $streams = [];
    $key = "$sid:$user"; $streams[$key] = $token;
    ftruncate($fp,0); rewind($fp); fwrite($fp,json_encode($streams)); fflush($fp);
    flock($fp,LOCK_UN); fclose($fp);
    header('Content-Type: text/event-stream');
    header('Connection: keep-alive');
    header('X-Accel-Buffering: no');
    $lifetime = random_int(25,55);
    header('X-Stream-Lifetime: ' . $lifetime);
    @ob_end_flush(); @ob_implicit_flush(true);
    $deadline = microtime(true) + $lifetime;
    while (microtime(true) < $deadline && !connection_aborted()) {
        $current = read_state($streamsPath, []);
        if (($current[$key] ?? '') !== $token) { echo "event: replaced\ndata: {\"type\":\"replaced\"}\n\n"; flush(); break; }
        $data = read_events("$state/events-$sid.json");
        $first = $data['events'][0]['id'] ?? (($data['seq'] ?? 0) + 1);
        if ($cursor > 0 && $cursor < (int)$first - 1) { echo "event: resync\ndata: {\"latest\":" . (int)($data['seq'] ?? 0) . "}\n\n"; flush(); break; }
        $event = next_event($data, $cursor);
        if ($event) { $cursor=(int)$event['id']; echo 'id: '.$cursor."\nevent: message\ndata: ".json_encode($event)."\n\n"; flush(); }
        else { echo ": heartbeat\n\n"; flush(); }
        usleep(200000);
    }
    exit;
}
reply(404, ['error'=>'not_found']);
