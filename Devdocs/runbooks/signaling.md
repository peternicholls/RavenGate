# Runbook: signaling service

For the person who runs RavenGate. The service passes setup messages between two browsers. It never handles files.

Run the commands below in the application folder (`backend/`). In the local acceptance environment, start each one with:

```bash
docker compose --env-file .artifacts/acceptance/acceptance.env -f backend/compose.acceptance.yaml exec app
```

## 1. How many shares can run at once

While two people set up their connection, each keeps one PHP worker busy, whether they receive by stream or by polling. Once their browsers are connected directly, the service **steps back**: they hold no worker and only check in once a minute. Some workers must stay free for everything else.

| Letter | Meaning | Setting |
|---|---|---|
| `W` | PHP workers on the host | `SIGNALING_WORKERS`; must equal the host's real number |
| `R` | Workers kept free | `SIGNALING_RESERVED_WORKERS` |
| `C` | Connections that can be held: `W − R` | Calculated |

**Shares that can set up at the same time = (W − R) ÷ 2, rounded down.** Transfers that are already running do not count.

| W | R | C | Shares setting up |
|---|---|---|---|
| 8 | 2 | 6 | 3 — the only combination that has been measured |
| 12 | 3 | 9 | 4 — calculated, not measured |
| 20 | 5 | 15 | 7 — calculated, not measured |

- This number leaves no spare place. A person waiting for approval also holds a connection, and one person too many slows messages for everyone. If you expect people to wait for approval, plan for fewer shares.
- Keep about a quarter of the workers free, as in the measured case. Measure any other combination before relying on it.
- If `SIGNALING_WORKERS` is higher than the real number, the service holds too many connections and ordinary requests stop. If you are not sure of the real number, use a lower one.

[capacity.md](../Phase002/evidence/capacity.md) has the measurements and their assumptions.

## 2. What a stream does

1. **Opens** if a place is free. Otherwise the client is told to wait 10–15 seconds.
2. **Closes** after a random 25–55 seconds, and the client reconnects at once. This is normal, so expect one to three openings per person each minute.
3. **Is replaced** if the same person opens a newer one for the same share. The older one stops within a second and that tab continues by polling. Each person may open 10 streams a minute.
4. **Is cleared up** if its worker dies. The place becomes free no later than 3 seconds after the stream's latest possible end, which is under a minute.

Someone who loses contact keeps their place in the share for 2 minutes. Someone who has stepped back keeps it for 10 minutes after each check-in. After that the other person is told.

If the service stops, transfers that are already running continue. Stopping it for up to 5 minutes has been tested and costs nobody their place.

## 3. Check the service

```bash
php artisan signal:health                # last 15 minutes
php artisan signal:health --minutes=60
```

| What you see | Meaning | Action |
|---|---|---|
| Connections held below the limit | Normal | None |
| People stepped back | Their browsers report a direct connection. They hold no place. | None |
| Streams closed: `lifetime`, `disconnected`, `session_ended`, `replaced` | Normal | None |
| Connections held at the limit, with `capacity` refusals | Full | Section 4 |
| Streams closed: `abandoned` | Workers are being stopped | Check that the host allows requests of 60 seconds, and its memory limit |
| Streams closed: `error`, or `exception` lines in the log | A fault | Look up the class name in the application log |
| Many moves to polling | Something between users and the service blocks or delays streams | Check buffering in section 5 |
| Many `limit_exceeded:join_attempts`, or locked shares | Someone may be guessing codes | The limits are working. The sender unlocks a share by signing in again. |
| Many `unauthenticated` refusals | Expired sign-ins, or unwanted traffic | If it continues, limit requests by address at the web server |
| Warning about expired messages | The scheduled clean-up is not running | Section 6 |

## 4. When the service is full

**How to recognise it**

- `signal:health` says "Every connection place is taken", and `capacity` refusals keep rising.
- The web server log shows status 503 for `stream`.
- Ordinary requests are still quick. If they are slow too, go to step 3.
- Messages between connected people may be slow, because everyone competes for a place each time a stream ends. In a one-minute test the slowest took 46 seconds and none were lost. In a longer overload the delay could grow, and messages expire after 10 minutes.

**What to do**

1. Wait two minutes and check again. Refused clients try again by themselves, and places become free as people leave or time out.
2. If it stays full, there is more demand than the host supports. Add workers on the host, then raise `SIGNALING_WORKERS` to match, then restart PHP. Never raise the setting alone.
3. If ordinary requests are slow, compare the real number of PHP workers with `SIGNALING_WORKERS`. Correct the setting and restart PHP.
4. If places stay taken when nobody is connected, restart PHP. Any places left behind are freed within a minute. Nobody needs a new approval if they reconnect within 2 minutes, or 10 minutes if they had stepped back.

Do not delete rows from the database by hand.

**How to know that it has recovered**: connections held are below the limit, the number of `capacity` refusals stops rising, and `/up` answers in under a second.

### Practise it

This uses synthetic data and only the local acceptance environment. It takes about five minutes.

```bash
scripts/acceptance-local.sh up
scripts/acceptance-local.sh load --only overload     # in a second terminal, run signal:health while this works
scripts/acceptance-local.sh down
```

The script fills the service, adds eight more clients for a minute, removes them and reports how long recovery took.

## 5. Host settings to check

Run `php artisan signal:check` after every change. It reports unsafe signaling settings. It cannot see the web server, so check those by hand.

| Setting | Needed value | Why |
|---|---|---|
| Real number of PHP workers | Equal to `SIGNALING_WORKERS` | Capacity is calculated from it |
| PHP `max_execution_time` | 60 | The service refuses to start if a stream could last longer than this |
| Web server and PHP-FPM request limits | At least 60 seconds | A shorter limit cuts streams off |
| Response buffering and compression for `/signal/` | Off | Otherwise streams arrive late and clients move to polling |
| PHP `output_buffering`, `zlib.output_compression` | Off | As above |
| `HTTPS` value passed to PHP | Set by the web server itself, never copied from a request header | The service refuses unencrypted requests |
| `REMOTE_ADDR` passed to PHP | The visitor's address, not a proxy's | Otherwise all visitors share one join limit |
| Plain HTTP | Refused, not redirected | Clients must never send a sign-in unencrypted |
| Access and error logs | No addresses, query strings, headers or request lines for `/signal/` | They contain private values |
| `LOG_CHANNEL` | `signaling`. `SIGNALING_LOG_STREAM` sets where it is written; the default is standard error. | This channel writes only listed, redacted fields |
| `SIGNALING_HASH_KEY` | At least 32 random characters, kept out of the database and its backups | It protects stored identities, addresses and codes. If it changes, nobody can return to an open share. |
| `SIGNALING_TEST_PRINCIPALS` | `false` | The service refuses to start in production otherwise |
| `APP_ENV`, `APP_DEBUG` | `production`, `false` | Safe errors |

[nginx.conf](../../backend/docker/acceptance/nginx.conf) and [php-fpm.conf](../../backend/docker/acceptance/php-fpm.conf) are working local examples. No production host has been tested.

## 6. Schedule the clean-up

**Required before real data is used.** Messages contain network addresses. They are never delivered after 10 minutes, but on a quiet service they stay in the database until something removes them. Add this to the host's scheduled tasks:

```text
*/15 * * * * cd /path/to/backend && php artisan signal:prune
```

This runs, finishes and exits. It is not a permanent process. Check it with `signal:health`, which warns if expired messages are more than 15 minutes overdue.

It does not remove operational events or the records of ended shares, because their retention period has not been agreed. Agree one before real data is used.
