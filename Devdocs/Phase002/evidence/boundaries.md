# What the service does not do

Task T094, for FR-007 and FR-036. Checked on 2026-12-23 against the running local acceptance environment and its source.

| The service has no… | How it was checked | Result |
|---|---|---|
| Upload or relay endpoint | Compared all running routes with [endpoints.json](../../../specs/002-signaling-control-plane/contracts/endpoints.json). `ContractTest` and `ci-local.sh` repeat this and fail on any difference. Also requested `POST /signal/upload` and other unlisted paths. | The six approved routes only. Unlisted paths gave 404, and wrong methods 405. |
| Way to send a large body | Sent 8,193 bytes and 70,000 bytes | Both refused with 413 |
| Relay server for file traffic (TURN) | Searched the service, browser and shared code for TURN addresses | None |
| Field for file content or keys | Listed every column of all 12 signaling tables. `EnvelopeRefusalTest` refuses any message with an extra field. | The only free-form column is the message body, limited to 8,192 bytes and kept for a short time. No column is meant for file content or keys. |
| Code that stores files | Searched for Laravel file uploads, storage and file writing | None |
| Permanently running background process | Listed the processes in the application container. Searched for queues, workers, WebSocket libraries and process control. | PHP-FPM and its eight request workers only |
| Socket server | Listed published ports | nginx on 8443 and 8880, on this computer only. The database and PHP are not published. |

**Limit of this check:** the service passes on connection details without interpreting them. It cannot tell whether a client has hidden other data in one. The size, rate and candidate limits keep any such use small: at most about 480 KB a minute for each person in each share.

**Stepping back**, added later the same day, uses the existing `ping` message with a header. It adds no endpoint, message type or background process. `ContractTest` and `ci-local.sh` compared the routes again and found the same six. The two new columns hold a time and an attempt number.

`signal:prune` is a scheduled command that finishes and exits, not a background process.
