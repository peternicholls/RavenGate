<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import Guide from '#lib/site/Guide.svelte';
	import SampleFile from '#lib/site/SampleFile.svelte';
</script>
<svelte:head>
	<title>Send, receive and restart large transfers — RavenGate</title>
	<meta name="description" content="Send project folders, video rushes, audio, ZIP files and disc images. Learn how to receive files, check delivery and recover after a disconnection." />
</svelte:head>
<Guide label="How it works" title="Your first transfer" description="Both people sign in and stay online. Files travel directly from one device to the other. There’s nothing to install."
	sections={[['sample','Try a test file'], ['send','Send files'], ['receive','Receive files'], ['verify','Compare codes'], ['large-files','Prepare large files'], ['restart','Restart and resume'], ['browsers','Browser support'], ['tailnet','Tailnet Mode']]}>
	<SampleFile />
	<h2 id="send">Send files</h2>
	<ol>
		<li><a href={siteBase + '/login'}>Sign in</a> with your invited address. {#if siteBase}Use the supplied test accounts, one per device. Both devices should open this same website.{:else}For a new email account, choose <strong>Create account</strong> and follow the verification email.{/if}</li>
		<li>Choose <strong>Send files</strong>. Select files or a folder, then <strong>Create invitation</strong>. You can also select files after connecting.</li>
		<li>Copy the entire private link and send it to one person. It expires after 24 hours, on closure or after successful completion.</li>
		<li><strong>Approve the recipient</strong> only when you recognise their verified address. Decline an unexpected request. If you sent the link to the wrong person, close the share or replace the invitation.</li>
	</ol>
	<p>Using Apple’s Hide My Email? Your organiser needs to invite the relay address Apple shares. Use the same sign-in method each time you return to a transfer.</p>
	<h2 id="receive">Receive files</h2>
	<p>Open the link or choose <a href={siteBase + '/join'}>Receive files</a> and paste it. Check who sent it, then choose <strong>Request access</strong>. The sender will see your verified email address.</p>
	<h2 id="verify">Compare your short codes</h2>
	<p>After approval, email the other person at an address you already trust. Compare the eight characters on both screens within 10 minutes. RavenGate never sends this email. The join code in the invitation is different.</p>
	<p>If the codes agree, each person chooses <strong>Codes match</strong>. If they differ, choose <strong>Codes differ</strong> and stop. A fresh attempt needs approval again. Three mismatches lock the share.</p>
	<p>The sender chooses <strong>Send files</strong>. The recipient checks the names and sizes, then chooses a destination folder or accepts individual downloads. Only open files from someone you trust.</p>
	<p>After the last byte arrives, the recipient’s device checks the contents against the original. When saving to a folder, it also checks the temporary file and the final copy. Wait for <strong>Transfer complete</strong>. If confirmation is still pending, select <strong>Retry confirmation</strong> once you’re online.</p>
	<p>For downloads, save each file or choose <strong>Download all as ZIP</strong> before leaving the page. The ZIP is made on the receiving device and may need extra memory. You can also <a href={siteBase + '/verify'}>check a saved copy yourself</a>.</p>
	<h2 id="large-files">Before sending a large project</h2>
	<p>Use a stable connection and plug both devices into power. Keep the original files unchanged. On the receiving computer, allow room for the files and a temporary working copy. Twice the batch size is a useful starting point. Your browser may need extra time to save very large files. Check space on the destination drive separately from the browser storage estimate.</p>
	<ul>
		<li><strong>Video rushes and audio.</strong> Select the camera originals, WAV masters or stems. Choose the whole camera card folder to keep its structure. RavenGate sends the original files without re-encoding them.</li>
		<li id="project-folders"><strong>Project folders.</strong> Collect linked media first. Choose the whole folder on desktop Chrome or Edge, or zip it first and send the ZIP. Recipients without folder access can choose <strong>Download all as ZIP</strong> for a smaller batch. It preserves the relative paths.</li>
		<li><strong>ZIP files and disc images.</strong> Select the archive, ISO or DMG as a single file. Make sure the receiving drive has enough space. Wait for the file check before unpacking an archive or mounting a disc image. Only open files from someone you trust.</li>
	</ul>
	<p>Use up to 1,000 files per invitation. Very long paths and large lists may need smaller batches. For multi-gigabyte transfers, choose a writable folder on the receiving device. The download-only option holds files in memory and has a 2 GiB safety limit. Available memory may run out sooner.</p>
	<h3>How long will it take?</h3>
	<p>At a steady 100 Mbps, sending 100 GB takes at least 2 hours 13 minutes. At 10 Mbps it takes over 22 hours. The slower of your upload and their download sets the pace. Leave time for file checks. Each sign-in lasts up to eight hours, so split a long job into smaller batches.</p>
	<p><a href={siteBase + '/test-network'}>Check your connection before you start →</a></p>
	<h2 id="restart">Restart or resume a transfer</h2>
	<h3>You need a break</h3>
	<p>Choose <strong>Pause</strong> on the sending device. Keep both tabs open. Choose <strong>Resume</strong> to continue, or reduce the upload limit to leave bandwidth for other work.</p>
	<h3 id="connection">The connection fails</h3>
	<p>If a transfer drops, leave both tabs open. RavenGate tries to reconnect up to three times within 30 seconds. Compare the fresh code before continuing.</p>
	<p>If you can’t connect, <a href={siteBase + '/test-network'}>test both networks</a>. A workplace firewall can block direct transfers. Try a trusted network that allows them and choose <strong>Try again</strong> on both devices. RavenGate won’t send the files through a relay instead.</p>
	<h3>You refreshed or closed a tab</h3>
	<p>Use the same browser profile and account. If the tab is gone, open <strong>Recent transfers</strong> in the <a href={siteBase + '/app'}>workspace</a> and choose <strong>Reopen</strong>. If you’re still waiting for approval, use the original link and request access again if asked.</p>
	<p>Compare the new code. The sender may need to reselect the originals. The recipient can grant access to the previous folder. RavenGate checks the saved parts before resuming.</p>
	<h3>It’s been a while</h3>
	<p>During a direct transfer, approval can lapse after 10 minutes without a check-in. It can lapse sooner during reconnection. A 24-hour invitation doesn’t guarantee 24 hours to resume. If approval has ended, start a new transfer in a fresh folder. The previous partial copy stays on your device.</p>
	<p>If you’re missing the folder, permission or saved progress, restart in a new folder. Keep the originals until the recipient confirms that all files arrived intact.</p>
	<h3>A file fails verification</h3>
	<p>Don’t use the incomplete copy. Leave any folder marked <strong>INCOMPLETE</strong> alone while checking the transfer. Check the source file and available space. Start a new transfer of the affected files. If the problem repeats, <a href={siteBase + '/support'}>get help</a>.</p>
	<h2 id="browsers">Which browser should I use?</h2>
	<ul>
		<li><strong>Desktop Chrome or Edge</strong> is recommended for large files and folder recovery. Use a normal browser window and allow local folder access.</li>
		<li><strong>Firefox</strong> uses individual downloads. Keep the session open. After a refresh you may need to start again.</li>
		<li><strong>Safari and mobile</strong> have limited memory and background support. Switching apps, locking the screen or moving the tab into the background can stop a transfer. Use a desktop for large projects.</li>
	</ul>
	<h2 id="tailnet">Optional Tailnet Mode</h2>
	<p>A <strong>tailnet</strong> is a private network you manage through Tailscale. Leave this option off for an ordinary transfer. It can help when a workplace network blocks a connection and both people already belong to the same tailnet.</p>
	<h3>Before you connect</h3>
	<ol>
		<li>On each device, open Tailscale. Check you’re signed in to the same network and both devices appear online. Follow your organisation’s network policy.</li>
		<li>The sender chooses <strong>Use Tailnet Mode</strong>. You can paste the Tailscale address shown on your device into the optional field to compare it with the device list. The field stays on this screen.</li>
		<li>Read the relay notice and confirm before creating the invitation. The recipient must also read it and confirm before requesting access.</li>
		<li>Approve the intended recipient and compare the short codes as usual. The browser still chooses the network route. The checkbox cannot force it to use Tailscale.</li>
	</ol>
	<h3>When to leave it off</h3>
	<p>If you cannot accept traffic through a third-party relay, avoid a relayed network path. Use a trusted network that allows direct connections. To change the choice after creating a share, close it and create a new invitation. <a href="https://tailscale.com/docs/reference/derp-servers" rel="noreferrer">How Tailscale uses relays</a>.</p>
	<blockquote>Tailnet Mode improves the chance of direct connection when both parties are on Tailscale, but cannot guarantee it. If Tailscale falls back to a DERP relay, your file bytes may transit Tailscale infrastructure. For guaranteed direct transfer with no relays, both parties must be on the same LAN or have open network paths.</blockquote>
	<p><a href={siteBase + '/technical'}>How the technology works →</a></p>
</Guide>
