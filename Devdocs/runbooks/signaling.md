# Runbook: signaling service

For the person who runs RavenGate. The service passes setup messages between two browsers. It never handles files.

To see how it works, open the [diagrams](../Phase002/diagrams.md). Start with [one share, from start to finish](../Phase002/diagrams.md#2-one-share-from-start-to-finish).

## Before you start

**How a share works**

1. The sender opens a share and gets a join code.
2. The receiver enters the code, and the sender approves them.
3. Their browsers exchange setup messages through the service, and both people confirm that they are connected to each other.
4. The browsers connect directly. The service **steps back**, and files go straight from one browser to the other.

**Words used here**

| Word | Meaning |
|---|---|
| Setting up | Steps 1 to 3, including the time spent waiting for someone to join or be approved |
| Connection | A request that the service holds open to deliver messages, by **stream** or by **polling** (repeated short waits). Each one keeps a PHP worker busy. |
| Connection place | Room for one connection |
| Refusal | The service's answer when it turns a request away. A `capacity` refusal means that every connection place is taken. |
| Membership | A person's right to be in a share. It can outlast a connection. If it ends, the receiver must join and be approved again. |
| `/up` | A page that answers 200 when the application is running |

**Where to run commands**

| | On a server | In the local test environment |
|---|---|---|
| Folder | The application folder, `backend/` | The top folder of the repository |
| Start and stop | As your host provides | `scripts/acceptance-local.sh up` and `scripts/acceptance-local.sh down` |
| `php artisan signal:health` | As written | `docker compose --env-file .artifacts/acceptance/acceptance.env -f backend/compose.acceptance.yaml exec app php artisan signal:health` |
| Test `/up` | `curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' https://YOUR-ADDRESS/up` | `curl -sk -o /dev/null -w '%{http_code} %{time_total}s\n' https://localhost:8443/up` |
| Web server log | Ask your host | `docker compose --env-file .artifacts/acceptance/acceptance.env -f backend/compose.acceptance.yaml logs web` |

For any other `php artisan` command, replace the last part in the same way. Use `-k` only locally, where the certificate is a test one.

## 1. How many shares can set up at once

Each person who is setting up needs one connection place. People whose browsers are connected directly need none: they only check in once a minute.

| Letter | Meaning | Setting |
|---|---|---|
| `W` | PHP workers on the host | `SIGNALING_WORKERS` |
| `R` | Workers kept free for everything else: a quarter of `W`, rounded up, and at least 2 | `SIGNALING_RESERVED_WORKERS` |
| `C` | Connection places: `W − R` | Calculated |

**Shares that can set up at once = (C − extra people) ÷ 2, rounded down.**

- A sender waiting for someone to join uses one place for as long as they wait.
- The first person asking to join uses the share's second place. **Extra people** are any others asking to join the same share. Each needs a place until the sender decides.
- If `C` is odd, the left-over place can serve one extra person, or one sender who is waiting alone.
- **Senders waiting alone add up.** On a host with 6 places, six senders waiting for someone to join fill the service, and nobody can finish joining them. A receiver can still enter a code, but then has to wait for a place. Count each as one place if you expect many to wait.
- Extra tabs in the same browser do not need extra places. Only one tab holds a connection for each person in a share.
- Decide how many extra people and waiting senders to allow for from how you expect the service to be used. There is no measured figure yet, and none for how long setting up takes.

| W | R | C | Shares setting up, no extra people | Basis |
|---|---|---|---|---|
| 8 | 2 | 6 | 3 | **Measured**, on one local computer |
| 11 | 3 | 8 | 4 | Calculated |
| 12 | 3 | 9 | 4 | Calculated |
| 14 | 4 | 10 | 5 | Calculated |
| 16 | 4 | 12 | 6 | Calculated |
| 20 | 5 | 15 | 7 | Calculated |

**Example.** You want 4 shares setting up, with room for 2 extra people. You need 4 × 2 + 2 = 10 places, so 14 workers with 4 kept free.

**Transfers that are already running** do not count towards this. Ten at once have been measured, with no effect on three new shares. No upper limit is known.

[capacity.md](../Phase002/evidence/capacity.md) has the measurements and their assumptions.

### Find the real number of workers

`W` must never be higher than the real number. If it is, the service can use every worker and ordinary requests stop. Lower is safe but supports fewer shares.

- **You manage the server (PHP-FPM):** run the command below. Ignore lines where `pm.max_children` follows a semicolon. If several remain, use the one for this site's pool, or the last one listed if they are for the same pool. If other sites use the same pool, count only the workers that are always available to this site.

  ```bash
  grep -rn 'pm.max_children' /etc/php* /usr/local/etc/php* 2>/dev/null
  ```

  To try it in the local test environment, put `docker compose --env-file .artifacts/acceptance/acceptance.env -f backend/compose.acceptance.yaml exec app sh -c "…"` around it. The answer there is 8.
- **A hosting company manages it:** ask these questions.
  1. How many PHP requests can my site run at the same time?
  2. Do other sites share that number? If so, ask how many are always available to this site, and use only that number.
  3. How long may one request run? The service needs at least 60 seconds. If the answer is less, the host is not suitable.
- **You cannot confirm it:** use the highest number that you are certain of. If you are not certain of at least 4, which supports one share, do not open the service. Do the same if the command finds nothing and nobody can tell you.

### Enter the settings

1. Set `SIGNALING_WORKERS` and `SIGNALING_RESERVED_WORKERS` in `backend/.env`, or wherever your host keeps environment settings.
2. If the host caches settings, run `php artisan config:cache`.
3. Restart PHP, using your host's control panel or service command.
4. Run `php artisan signal:check`. Then run `php artisan signal:health` and compare "Connections held … of C" with your calculation.

### Calculated figures

Use calculated figures to choose a host, not to open the service. Only 8 workers with 2 kept free has been measured, and that was on a local computer. **Before real use, the developers must measure the chosen host.** The present load test works only locally, so they must adapt it first. Measure again after changing the number of workers. In an overload you may add workers first and have them measured afterwards, as section 4 describes.

## 2. What to expect

**Streams**

1. A stream **opens** if a connection place is free. Otherwise the browser is told to wait 10–15 seconds and then asks again by itself. Polling needs a place too, so it does not avoid the wait. Asking counts as contact, so the person stays a member meanwhile.
2. It **closes** after a random 25–55 seconds, and the browser reconnects at once. This is normal: expect one to three openings a minute for each person setting up.
3. It **is replaced** if the same person opens a newer one for the same share. The older tab keeps asking by polling, but is answered at once and holds no place while the newer one is connected. Each person may open 10 streams a minute.
4. It **is cleared up** if its worker dies. The connection place is free again in under a minute.

**Losing contact, or stopping the service**

| Person | Membership lasts | If the service stops |
|---|---|---|
| Setting up | 2 minutes after their last contact | They cannot exchange messages. If more than 2 minutes pass without contact, membership ends, even though the service caused it. The share and its join code stay valid for up to 24 hours after the share was created. The sender reopens the page, and the receiver joins and is approved again. |
| Connected directly | 10 minutes after their last check-in, which happens once a minute | **Their transfer continues.** A 5-minute stop was tested and both people stayed members. After a stop of 9 minutes or more, membership can end. The transfer still continues, but a lost connection can then not be repaired without joining again. |

For planned work, keep the service down for less than 2 minutes if you can.

## 3. Check the service

```bash
php artisan signal:health                # last 15 minutes
php artisan signal:health --minutes=60
```

The first table shows the present. The second adds up everything in the period, so **it still counts problems that have ended**. To see whether something is happening now, count only the last minute:

```bash
php artisan signal:health --minutes=1
```

The `capacity` line under "Requests refused" is left out when there are none.

| What you see | Meaning | Action |
|---|---|---|
| Connections held below the limit | Normal | None |
| At the limit, with no `capacity` refusals in the last minute | Fully used, but nobody is being turned away. The command still says "New connections are being asked to wait": it says so whenever all places are taken. | Watch. Consider more workers if it happens often. |
| `capacity` refusals in the last minute | Overloaded. One person who is kept waiting causes about 4 to 6 a minute. | Section 4 |
| Open shares, but nobody present | Normal. A share stays open for up to 24 hours after it was created. | None |
| People stepped back (also counted in "People present") | Their browsers report a direct connection. They hold no connection place. | None |
| Streams closed: `lifetime`, `disconnected`, `session_ended`, `replaced` | Normal | None |
| Streams closed: `abandoned` | Workers are being stopped | Check that the host allows requests of 60 seconds, and its memory limit |
| Streams closed: `error`, or `exception` lines in the log | A fault | Look up the class name in the application log |
| Many moves to polling | Something between users and the service blocks or delays streams | Check buffering in section 5 |
| Many `limit_exceeded:join_attempts`, or locked shares | Someone may be guessing codes. A locked share refuses new people. | The limits are working. The share is unlocked when its sender signs in to RavenGate again. |
| Many `unauthenticated` refusals | Expired sign-ins, or unwanted traffic | If it continues, limit requests by address at the web server |
| Warning about expired messages | The scheduled clean-up is not running | Section 6 |

## 4. When the service is overloaded

**How to recognise it**

- `signal:health --minutes=1` shows `capacity` refusals. **This is the main sign.**
- The web server log shows recent lines with status 503 for `stream`. This is only part of the refusals, because a refused poll is logged as 200. In the local environment, add `--since 1m` after `logs`.
- `/up` still answers in under a second. If it is slower, go to step 3. If it fails, go to step 5.
- Setup messages **may** be slow, because people compete for a connection place each time a stream ends. With 8 workers and eight extra clients for one minute, the slowest message took 46 seconds in one run and 0.3 seconds in another. None were lost. In a longer overload the delay could grow, and messages expire after 10 minutes.

Transfers that are already running are not affected.

**What to do**

1. **Wait two minutes and check again.** Refused browsers try again by themselves, and connection places become free as people connect directly, leave or time out.
2. **If the last minute still shows refusals after about 10 minutes, or this happens often, add workers.** There is more demand than the host supports. If you cannot add any, running transfers are safe, but new people will have to wait. Tell the developers.
   1. Add the workers on the host. With PHP-FPM, raise `pm.max_children` and check that the server has enough memory for them.
   2. Raise `SIGNALING_WORKERS` to match, and set `SIGNALING_RESERVED_WORKERS` to a quarter of it, rounded up, and at least 2.
   3. Follow "Enter the settings" in section 1. One restart covers both changes. Never raise the settings without adding real workers.
   4. Ask the developers to measure the new number of workers afterwards. Until then, treat its capacity as calculated.
3. **If `/up` takes over a second, compare the real number of workers with `SIGNALING_WORKERS`.** If the setting is higher, lower it to the real number, work out the workers kept free again, and follow "Enter the settings" in section 1. If they match, the cause is elsewhere: check the server's processor, memory and database.
4. **If connection places are still taken two minutes after "People present" reaches 0, restart PHP.** Places left by a stopped worker normally clear by themselves within a minute, so wait first. Keep the restart under 2 minutes, so that nobody loses their membership.
5. **If `/up` does not answer, or answers with anything other than 200, the application is down.** This is not an overload. Check that the web server and PHP are running, then the application log, then the database. Section 2 says what happens to people meanwhile. When it answers again, run `php artisan signal:check`.

Do not delete rows from the database by hand.

**How to know that it has recovered**

1. `signal:health --minutes=1` shows no `capacity` refusals, twice, a minute apart. **This is the main sign.**
2. `/up` answers 200 in under a second.
3. Connections held then fall below the limit as people finish. If they stay at the limit without new refusals, the service is fully used but no longer overloaded.

Do not judge recovery by the 15-minute figures. In a long overload, old refusals drop out as new ones arrive, so the total can stay level while people are still being turned away.

### Practise it

This uses synthetic data and only the local test environment. It takes about five minutes. Docker must be running and port 8443 must be free. Run everything from the top folder of the repository.

1. Start the environment: `scripts/acceptance-local.sh up`
2. Start the practice: `scripts/acceptance-local.sh load --only overload`
3. In a second terminal, repeat this about every 20 seconds, and test `/up` as shown in the first table:

   ```bash
   docker compose --env-file .artifacts/acceptance/acceptance.env -f backend/compose.acceptance.yaml exec app php artisan signal:health --minutes=1
   ```

4. When the script has finished, wait a minute and take two last readings, a minute apart. Then stop the environment: `scripts/acceptance-local.sh down`

| Time from the start of the practice | What happens | What `signal:health --minutes=1` shows |
|---|---|---|
| First minute | Three shares fill all six connection places | 6 of 6, no `capacity` refusals: fully used |
| Second minute | Eight more clients ask again every second | 6 of 6, with `capacity` refusals: **overloaded** |
| Next 30 seconds or so | The extra clients have stopped. The first six continue. | 6 of 6. Refusals from the last minute still show, and their number falls. |
| The script ends | It removes everyone and prints `PASS` | 0 of 6 |
| A minute later | Nothing | No `capacity` refusals: **recovered**. Seven shares stay open: the first three, and four from the extra clients. |

- Refusals rise far faster here than in real use, because these clients ignore the wait that real browsers respect.
- In the script's results, `recovery_seconds` says how long **ordinary requests** took to return to normal after the extra clients stopped. It is usually 0, because they never slowed down. `refused_connections` counts the refusals. `busy_workers` can reach 8, because ordinary requests use the workers kept free for them.
- If the script prints `FAIL`, stop the environment and send its results to the developers.
- Slow messages may not appear.
- This practises waiting only (step 1). Adding workers and restarting PHP depend on the host, so try them there before real use.

## 5. Host settings to check

Run `php artisan signal:check` after every change. It reports unsafe signaling settings. It cannot see the web server, so check those by hand.

| Setting | Needed value | Why |
|---|---|---|
| Real number of PHP workers | Never less than `SIGNALING_WORKERS`; best if equal | Capacity is calculated from it |
| PHP `max_execution_time` | 60 or more | The service refuses to start if a stream could last longer than this |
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
