<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import Guide from '#lib/site/Guide.svelte';
</script>
<svelte:head>
	<title>How direct transfer works — RavenGate</title>
	<meta name="description" content="What RavenGate exchanges to connect two devices, how encryption protects the transfer and how to check the connection yourself." />
</svelte:head>
<Guide label="Technology" title="How the files travel" description="RavenGate introduces the two devices. They send files to each other over a separate, encrypted connection."
	sections={[['inspect','Check it yourself'], ['sign-in','Sign-in and approval'], ['route','Finding a route'], ['code','The short code'], ['data','Sending large files'], ['restart','Recovery']]}>
	<h2 id="sign-in">The invitation starts a conversation</h2>
	<p>Both people sign in through a trusted identity provider using <a href="https://openid.net/specs/openid-connect-core-1_0.html" rel="noreferrer">OpenID Connect</a>. RavenGate checks the signed identity and verified email against the beta list. An invitation identifies a share. The sender decides which request to approve.</p>
	<p>Only after approval do the devices exchange network information. The service passes short setup messages using HTTPS. It can keep a connection open for updates or let the browser ask periodically.</p>
	<h2 id="route">The devices find a route</h2>
	<p>The browsers use WebRTC to try possible paths. A discovery service called STUN can help identify a public address. It never handles the file. RavenGate doesn’t configure a TURN file relay. If no direct path works, the transfer stops.</p>
	<p>Once connected, the devices check in with RavenGate about once a minute. The file stream runs independently of those check-ins. A brief service interruption can leave the transfer running. Signing out ends access.</p>
	<p>A browser can report the type of WebRTC connection. It cannot see every underlying network hop. In particular, an optional <a href={siteBase + '/help#tailnet'}>Tailscale connection may use a DERP relay</a>.</p>
	<h2 id="code">Why compare a short code?</h2>
	<p>Each device independently combines the two connection certificate fingerprints in sender and recipient order. It hashes the result with SHA-256 and displays the first 40 bits as eight characters. A different connection should produce a different code.</p>
	<p>Compare the two codes in a trusted email conversation. RavenGate receives your yes or no decision. It doesn’t carry the code for you. If you reconnect, compare the new code. If you’re unsure, stop.</p>
	<h2 id="data">Large files move in small pieces</h2>
	<p>The sender’s device reads each original in slices and calculates a SHA-256 fingerprint. After both confirmations, it sends the list of names, sizes and fingerprints to the recipient. The recipient must accept before any file contents move.</p>
	<p>The default file chunk is 1 MiB. The browser sends smaller pieces so a single message fits the connection. An ordered, reliable <a href="https://www.rfc-editor.org/rfc/rfc8831.html" rel="noreferrer">WebRTC data channel</a> carries them. DTLS encrypts and authenticates the connection in transit. This beta adds no separate encryption to the saved copy.</p>
	<p>The recipient reports which chunks arrived. The sender can resend gaps and limit how much data is in flight. The receiving device calculates a new whole-file fingerprint and compares it with the original. This catches changes to the file. It cannot tell whether the original was safe to open.</p>
	<h2 id="restart">Recovery uses checked local progress</h2>
	<p>Where supported, the recipient writes to a partial file in a folder they choose. Only after a write is committed does RavenGate save a record of that progress in the browser. Recovery checks the same file and its saved ranges before skipping any data. Missing or changed parts must be sent again.</p>
	<p><a href={siteBase + '/help#restart'}>What to do after an interruption →</a></p>
	<h2 id="inspect">Check a transfer yourself</h2>
	<ol>
		<li>Start with a test file you can share. After confirmation, open <strong>Connection details</strong> in the workspace. Look for the encrypted connection and the type of route your browser reports.</li>
		<li>Open your browser’s developer tools and choose <strong>Network</strong>. Filter for the RavenGate site. Expect sign-in, share requests and small setup messages. You should see no HTTP file upload. Don’t share a raw network capture. It may include credentials.</li>
		<li>For a second view, use <code>chrome://webrtc-internals</code> in Chrome or <code>about:webrtc</code> in Firefox. Open it before you start. Watch the data-channel byte counts increase as the file moves.</li>
		<li>Compare the original and saved file with the <a href={siteBase + '/verify'}>local file checker</a>, or use an independent SHA-256 tool. On macOS, use <code>shasum -a 256 "file.mov"</code>. On Windows PowerShell, use <code>Get-FileHash -Algorithm SHA256 "file.mov"</code>. The values should match exactly.</li>
	</ol>
	<h3>What we measured in the beta</h3>
	<p>Two signed-in Chrome sessions transferred a test disc image just over 4 GiB. The browser reported an encrypted, direct connection. The largest HTTP request body we observed during the transfer was 177 bytes. The saved file’s SHA-256 matched an independent calculation. We used one computer and a temporary browser folder. This test doesn’t measure internet speed or prove what every installation does.</p>
	<p><a href={siteBase + '/help#sample'}>Try it yourself with a test file →</a></p>
	<p>These checks tell you about this transfer. They can’t certify the website or the recipient’s device. The public <a href="https://github.com/peternicholls/RavenGate" rel="noreferrer">source repository</a> may differ from the running beta. Ask the operator for this build’s revision and verification results.</p>
	<p>Further reading includes the <a href="https://www.rfc-editor.org/rfc/rfc8827.html" rel="noreferrer">WebRTC security architecture</a> and <a href="https://www.w3.org/TR/webrtc-stats/" rel="noreferrer">browser connection statistics</a>.</p>
</Guide>
