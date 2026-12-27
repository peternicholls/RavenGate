# Share lifecycle HTTP contract

All /api/shares endpoints use the authenticated web session. Mutations require the Laravel CSRF token in X-CSRF-TOKEN. Responses are JSON and never cacheable. An unauthenticated caller receives 401. An authenticated user without access receives 404 or 403 without revealing identity or share metadata.

## Session grants

- POST /api/shares creates a server-generated UUID and returns {shareId, authorization}. The authorization value includes the Bearer prefix. Call the existing signaling client with role sender and this value, then send share_created to obtain the one-time {code} result. The invitation consists of shareId and code.
- POST /api/shares/join with {shareId,code} returns {shareId, authorization}. Use role receiver and send share_join with {code}. A valid invitation also returns {tailnet,senderEmail} for informed consent. The preview does not consume a successful join attempt. A grant does not establish membership or bypass join throttles.
- POST /api/shares/{shareId}/grant with {role: "sender"|"receiver"} returns {shareId, authorization}. Only an existing participant may refresh a grant. Grants are short-lived, tied to the current verified login session and scoped to one share and role.

## Approval and operation

- GET /api/shares/{shareId} returns {pending: [{requestId, email}], approved: null|{requestId,email}, locked: boolean, completed: boolean, status: "open"|"closed"|"expired"} for the sender. A receiver receives only their own request and no other identities. The completed flag is true only for the sender or approved receiver after the receiver reports completion. Manual closure leaves it false. Refresh after share_request or state/resync.
- POST /api/shares/{shareId}/action with {action: "close"|"unlock"|"regenerate"|"replace"} requires the owner. Close is terminal. Unlock clears a locked live share's mismatch count. A brute-force lock requires a fresh sign-in. Replace removes the current receiver and permits a new join with the same code. Regenerate closes the old share and returns {shareId, authorization} for a new share, then send share_created to obtain its code.
- POST /api/shares/{shareId}/gate with {negotiation: integer} requires the approved receiver, current negotiation and bilateral SAS confirmation. It records the receiver's acceptance of the manifest over the direct channel and returns {ready: true}. The service cannot independently verify the manifest. The existing transfer_complete signal carries the negotiation header and is accepted only for that active gate.
- The existing sas_confirm signal carries {negotiation, confirmed}. A negative comparison invalidates the attempt, counts once, and requires fresh approval and comparison. Three failures lock joins. The sender can unlock a live share. A timeout never counts as a mismatch.

Errors use {error: {category, ...}} with 401 for expired authentication, 403 for denied access, 409 for invalid lifecycle state and 429 for limits. Never include codes or email addresses in logs.

## Comparison controls and limits

| Control | Position | Meaning |
|---|---|---|
| `trust_failed` | Yes | Includes `reason` (mismatch or timeout), `locked`, `request_id` and the new `negotiation`. Both peers discard the old connection. The sender must approve the new request. |

| Limit | Value |
|---|---|
| `sas_failures` | 3 |
| `active_shares_per_principal` | 10 |
| `creations_per_hour` | 50 |
| `previews_per_principal_per_minute` | 30 |
| `previews_per_address_per_minute` | 60 |
| `sas_wait_ms` | 600000 |

The comparison deadline starts when the answer is accepted. It is evaluated on the next request or scheduled share settlement. An expired comparison does not count as a mismatch.

Invitation previews are limited to 30 per authenticated identity and 60 per network address per minute. Unknown share identifiers never create share-specific records. Successful previews do not consume the share join allowance.

## Current invitations

GET /api/shares returns `{shares:[{shareId,role,status,completed,expiresAt,locked,tailnet,approved}]}`. The list contains up to 100 unexpired owned shares and currently approved receiver shares, including completed shares. Expiry is server time in epoch milliseconds. The response contains no codes or identities. Listing has no signaling session side effects. Reopening a connection requires current authorization and fresh SAS verification.

## Additional signaling limits

| Limit | Retryable | Status | Meaning |
|---|---|---|---|
| `shares` | false | 429 | Active invitation or hourly creation limit reached. The sender may close unused invitations or wait. |
