<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import Guide from '#lib/site/Guide.svelte';

	const sections = [
		{ id: 'sign-in', title: 'Who can receive the files?', content: approval },
		{ id: 'route', title: 'How the browsers connect', content: route },
		{ id: 'code', title: 'Why compare a short code?', content: code },
		{ id: 'data', title: 'Large files move in small pieces', content: data },
		{ id: 'restart', title: 'What happens if the connection drops?', content: restart },
		{ id: 'measurements', title: 'What we measured in the beta', content: measurements },
		{ id: 'inspect', title: 'Check a transfer yourself', content: inspect }
	];
</script>

<svelte:head>
	<title>How direct transfer works — RavenGate</title>
	<meta name="description" content="How RavenGate connects two browsers, how they protect your files in transit and how to check a transfer yourself." />
</svelte:head>

<Guide label="Technology" title="How the files travel"
	description="RavenGate handles sign-in and helps your browsers connect. The browsers send the files to each other over an encrypted connection. RavenGate’s servers never receive or store the files."
	sections={sections.map(({ id, title }) => [id, title])}>
	{#each sections as section}
		<h2 id={section.id}>{section.title}</h2>
		{@render section.content()}
	{/each}
</Guide>

{#snippet approval()}
	<p>Both people sign in with an email address invited to the beta. The transfer link lets the recipient request access. The sender sees the recipient’s verified email address and decides whether to approve the request.</p>
	<p>Only after approval does RavenGate pass the network details between the browsers so they can connect.</p>
	<details>
		<summary>Sign-in and connection setup</summary>
		<p>The sign-in provider uses <a href="https://openid.net/specs/openid-connect-core-1_0.html" rel="noreferrer">OpenID Connect</a>. RavenGate checks the signed identity and verified email address against the beta list.</p>
		<p>The browsers exchange short setup messages through RavenGate over HTTPS. Each browser can keep a connection open for updates or ask for them at intervals.</p>
	</details>
{/snippet}

{#snippet route()}
	<p>The browsers use WebRTC to find a route between the two devices. A separate service can help each browser find its public network address. That service never handles the files.</p>
	<p>If the browsers can’t connect, the transfer stops. RavenGate doesn’t provide a relay to carry the files. If you use <a href={siteBase + '/help#tailnet'}>Tailnet Mode</a>, Tailscale may relay the encrypted traffic. Your browser can’t reliably tell you whether it did.</p>
	<p>Both devices check in with RavenGate about once a minute. The files travel separately, so the transfer can continue through a brief interruption to those check-ins. Signing out ends access.</p>
	<details>
		<summary>What the browser can tell you about the route</summary>
		<p>STUN is the service that helps a browser discover its public address. TURN is a way to relay traffic when a direct connection fails. RavenGate doesn’t configure a TURN relay.</p>
		<p>The browser reports the route WebRTC chose. It can’t see every step the traffic takes underneath that connection, including whether Tailscale used one of its relays, called DERP servers.</p>
	</details>
{/snippet}

{#snippet code()}
	<p>The code helps you check that the encrypted connection reaches the person you expect. Each browser calculates an eight-character code from the same pair of connection certificates.</p>
	<p>Compare the codes by email using an address you already trust. RavenGate receives each person’s decision but never sends the code for you. If the codes differ or you’re unsure, stop. If you reconnect, compare the new codes.</p>
	<details>
		<summary>How the browsers calculate the code</summary>
		<p>Each certificate has a digital fingerprint. Both browsers combine the sender’s fingerprint followed by the recipient’s, then apply the SHA-256 hash function. The first 40 bits of the result give the eight characters you see. This code checks the connection. The files have their own fingerprints.</p>
	</details>
{/snippet}

{#snippet data()}
	<p>Once both people confirm that the codes match, the recipient sees the file names and sizes. The sender’s browser also sends a digital fingerprint for each file. The files themselves only start moving when the recipient accepts.</p>
	<p>The receiving browser keeps track of which pieces arrive so the sender can resend any that are missing. Once the whole file arrives, the receiving browser calculates its fingerprint and compares it with the original. A match tells you the contents are the same. It can’t tell you whether the file is safe to open.</p>
	<p>The connection protects the files in transit. RavenGate doesn’t add encryption to the copy you save.</p>
	<details>
		<summary>How the browsers send and check the pieces</summary>
		<p>The sender’s browser reads each file in stages to calculate its SHA-256 fingerprint. For transfer, it divides the file into chunks of 1 MiB by default. Each chunk travels in smaller messages that fit the connection.</p>
		<p>A <a href="https://www.rfc-editor.org/rfc/rfc8831.html" rel="noreferrer">WebRTC data channel</a> delivers messages reliably and in order. DTLS authenticates the connection and encrypts the messages. The sender limits how much data it sends before the receiver confirms which chunks arrived.</p>
	</details>
{/snippet}

{#snippet restart()}
	<p>If your browser supports saving to a folder, it can keep a partial copy there. It records each piece only after saving it. When you resume, the browser checks the saved pieces against its records. Anything missing or changed has to be sent again.</p>
	<p><a href={siteBase + '/help#restart'}>How to restart or resume a transfer →</a></p>
{/snippet}

{#snippet measurements()}
	<p>In two tests on one Mac, we sent a disc image of just over 4 GiB between two Chrome profiles. In both tests the browser reported a direct, encrypted connection. The saved copies matched the originals in an independent SHA-256 check.</p>
	<p>We also measured how much data the browser sent to the website in each HTTP request. After setup, the largest request body we saw was 177 bytes.</p>
	<p>We used a temporary browser folder. These tests show what happened on that Mac. They don’t measure internet speeds or establish how every network routes a transfer.</p>
{/snippet}

{#snippet inspect()}
	<p>Try a <a href={siteBase + '/help#sample'}>test file</a>. During the transfer, open <strong>Connection details</strong> to see whether the connection is encrypted and which route your browser reports. Afterwards, use the <a href={siteBase + '/verify'}>file checker</a> to compare the saved copy with the original.</p>
	<p>These checks apply to this transfer. They can’t certify the website or either device.</p>
	<details>
		<summary>Inspect network traffic and verify a file independently</summary>
		<ol>
			<li>Before starting, open your browser’s developer tools and choose <strong>Network</strong>. Filter for the RavenGate site. Don’t share a raw network capture. It may include credentials.</li>
			<li>In a separate tab, open <code>chrome://webrtc-internals</code> in Chrome or <code>about:webrtc</code> in Firefox.</li>
			<li>Start the transfer. The WebRTC data channel’s byte counts should rise as the file moves. In the Network panel, look for sign-in, access requests and small setup messages. You should see no HTTP file upload to RavenGate.</li>
			<li>After saving the file, calculate the SHA-256 fingerprint of both copies. Replace <code>file.mov</code> with the file name. On macOS, use <code>shasum -a 256 "file.mov"</code>. In Windows PowerShell, use <code>Get-FileHash -Algorithm SHA256 "file.mov"</code>. The values should match exactly.</li>
		</ol>
		<p>The public <a href="https://github.com/peternicholls/RavenGate" rel="noreferrer">source repository</a> may differ from the running beta. Ask the operator for this build’s revision and verification results.</p>
		<p>Further reading includes the <a href="https://www.rfc-editor.org/rfc/rfc8827.html" rel="noreferrer">WebRTC security architecture</a> and <a href="https://www.w3.org/TR/webrtc-stats/" rel="noreferrer">browser connection statistics</a>.</p>
	</details>
{/snippet}

<style>
	details { border-block: 1px solid var(--line); }
	summary { cursor: pointer; color: var(--accent-dark); font-weight: 650; padding-block: 1rem; }
	summary:hover { text-decoration: underline; }
</style>
