# Design decisions for the beta

| Decision | Reason | Alternative considered |
|---|---|---|
| Managed OpenID Connect for hosted use and a disposable local issuer | The owner selected managed identity. Use one trusted issuer with verified email and explicit beta eligibility, with Apple and Google brokered upstream. The local realm exercises the protocol without sending external mail. | App-owned passwords duplicate account recovery and do not satisfy the identity requirement. |
| Authorization code, PKCE, single-use state and nonce, validated signed identity | Bind each sign-in to this browser and application. Check the configured issuer, audience, expiry, verified address and invite list before access. | A browser-supplied address or long-lived bearer would be insufficient. |
| Short, session-bound share grants | Preserve the existing signaling envelope while limiting authority to one role and share. Only verified members see identity details. | Exposing identity in signaling messages would increase replay and privacy risk. |
| A private link fragment | The browser can keep the invitation out of web paths and referrer logs. Remove the fragment on consumption. | Plain query parameters would be recorded by common access logs. |
| Static public site with same-origin PHP routes | Supports a pre-rendered website and the existing shared-hosting constraint. No live Node process is required. | The former automatic adapter had no concrete deploy target. |
| Keep the existing protocol and handle SCTP limits below it | Logical chunks retain their format while each send can respect the negotiated ceiling. | Sending full 1 MiB chunks as one browser message already failed a feasibility pair. |

References used for the design include [OpenID Connect Core §3.1](https://openid.net/specs/openid-connect-core-1_0.html#CodeFlowAuth), [OAuth security guidance](https://www.rfc-editor.org/rfc/rfc9700.html), [Auth0 social connections](https://auth0.com/docs/authenticate/identity-providers/social-identity-providers), [WebRTC security architecture](https://www.rfc-editor.org/rfc/rfc8827.html), [SvelteKit static deployment](https://svelte.dev/docs/kit/adapter-static) and [the local transport study](../../Devdocs/adr/010-framing.md).

## Public presentation

The two reference sites, [Proton Drive](https://proton.me/drive) and [Hexiosec Transfer](https://hexiosec.com/transfer/files/), informed the short opening promise, large-file examples and progressive explanation of privacy. The RavenGate device illustration is an [original SVG](../../frontend/src/lib/site/DirectTransfer.svelte). The public site distinguishes a direct handoff from hosted storage and explains the third-party Tailnet exception. The [Google branding assets](https://developers.google.com/identity/branding-guidelines) and [Apple sign-in button](https://developer.apple.com/documentation/signinwithapple/displaying-sign-in-with-apple-buttons-on-the-web) are served locally. No third-party button script or font host runs on these pages.
