# SvelteKit integration contract

## Public surface

The PRD names `@p2ptransfer/sveltekit`. Confirm the package name and publishing ownership before public distribution. Provide typed transfer and signaling stores plus ShareCreate, ShareJoin, TransferProgress, SASConfirm and NetworkTest components. Document lifecycle, cleanup, events, capability requirements, styles and access to the underlying controller. Server imports must be safe during SSR.

## Server adapter

Provide `+server.ts` handlers for the documented signaling integration. The host application supplies its authenticated session and authorization checks. Requests are scoped to one share and role and forwarded to the authoritative Laravel service. Preserve the message envelope, status codes, bounded stream lifetime, one stream per user/share, replay positions, size limits and long-poll parity. Do not forward arbitrary URLs or file bodies. Define deployment and timeout requirements for streaming runtimes. Avoid logging credentials or message bodies.

## Compatibility

Publish a versioned API and peer dependency range. Keep the v1 and v1.5 capability negotiation explicit. Test install from the actual packed archive and use a separate sample application for integration. Reject missing authentication and unsupported configurations. All documentation URLs are clean.
