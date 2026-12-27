<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import Guide from '#lib/site/Guide.svelte';
</script>
<svelte:head>
	<title>How to verify your privacy — RavenGate</title>
	<meta name="description" content="Which data stays on your devices, what RavenGate needs to connect you, and how to verify a peer-to-peer transfer." />
</svelte:head>
<Guide label="Privacy and security" title="Who can see my files?" description="Your files travel from your device to the recipient you approve. RavenGate’s servers do not receive or store file contents."
	sections={[['records','What we process'], ['proof','Check the promise'], ['controls','Who gets access'], ['duration','How long we keep it'], ['limits','Limits and risks']]}>
	<h2 id="proof">Three checks you can make</h2>
	<ol>
		<li><strong>Check the person.</strong> Look at the verified address before approving a request. Compare your short code in a trusted email conversation. Each device calculates it independently.</li>
		<li><strong>Check the route.</strong> Open <strong>Connection details</strong> during a transfer. The figures come from your own browser. You can also watch the file move using <a href={siteBase + '/technical#inspect'}>your browser’s network tools</a>.</li>
		<li><strong>Check the result.</strong> The receiving device compares the SHA-256 fingerprint of each file with the original. You can <a href={siteBase + '/verify'}>check a saved file</a> yourself. RavenGate records the recipient’s confirmation and cannot independently inspect the files.</li>
	</ol>
	<h2 id="controls">A link alone cannot open your files</h2>
	<p>The link lets an invited tester ask for access. You choose one verified recipient. Names and sizes are shared with that person only after you both confirm the short code. They review the list and accept before the files move.</p>
	<p>The connection is encrypted in transit. There’s no cloud copy waiting to be downloaded. If the devices can’t connect, RavenGate stops. It offers no fallback file relay.</p>
	<h2 id="records">What goes where</h2>
	<h3>On your devices</h3>
	<p>Files, filenames, sizes, checksums and the short code stay with the two people taking part. Your email provider handles the message you send to compare codes. Never attach the files to that message.</p>
	<p>A session cookie keeps you signed in. A local flag helps the site show the right sign-in controls across tabs. Neither contains your files. For recovery, your browser can keep the file list, fingerprints, saved ranges and references to the folder you chose. Partial files are written to local storage. A transfer log downloads to your device only when requested. Review it before sharing.</p>
	<h3>At RavenGate</h3>
	<p>We need a verified account identifier and email address, invitation reference, approval decisions, expiry and connection information. We keep limited records of events such as failed comparisons. We receive a yes or no decision about the code, never the short code itself.</p>
	<h3>At other services</h3>
	<p>The sign-in provider handles registration, authentication and verification email. Connecting can reveal a network address to the other person and a discovery service. The hosted default uses Google’s STUN service to find a route. That service does not receive your files.</p>
	<p>If you choose <a href={siteBase + '/help#tailnet'}>Tailnet Mode</a>, Tailscale may relay encrypted traffic. Your browser cannot tell whether that happened. See <a href="https://tailscale.com/docs/reference/derp-servers" rel="noreferrer">how Tailscale relays work</a>.</p>
	<h2 id="duration">Beta retention</h2>
	<ul>
		<li>Sign-in access lasts up to 8 hours. Sign out to end it sooner.</li>
		<li>Setup messages expire after 10 minutes. The share and its associated records have a 24-hour window.</li>
		<li>Operational events in the application database expire after 7 days. Scheduled cleanup runs every 15 minutes. Hosting logs and backups have separate retention settings. Ask your organiser for the policy on this installation.</li>
		<li>On your device, recovery records are eligible for removal after 24 hours. Clearing site data removes saved progress. Files you saved remain on your device.</li>
	</ul>
	<p>Your identity provider, email service, device backups and any folder sync software have separate policies. Choose a local folder outside cloud sync if you want the copy to stay on that device.</p>
	<h2 id="limits">Where the protection ends</h2>
	<p>Closing a share stops new access. It cannot recall a file already received. Your recipient controls their copy. A successful integrity check does not make a file safe to open.</p>
	<p>You still rely on the website code, your devices and the email conversation you use to check the connection. The beta has no independent external security certification. Use test files first. Ask your beta organiser about access or deletion requests.</p>
	<a class="button secondary" href={siteBase + '/technical'}>See how it works</a>
</Guide>
