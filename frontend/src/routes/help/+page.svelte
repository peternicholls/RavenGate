<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import Guide from '#lib/site/Guide.svelte';
	import SampleFile from '#lib/site/SampleFile.svelte';

	const sections = [
		{ id: 'sample', title: 'Try a test file', content: sample },
		{ id: 'send', title: 'Send an invitation', content: send },
		{ id: 'receive', title: 'Request access', content: receive },
		{ id: 'verify', title: 'Compare your short codes', content: verify },
		{ id: 'save', title: 'Send and save the files', content: save },
		{ id: 'browsers', title: 'Which browser should I use?', content: browsers },
		{ id: 'large-files', title: 'Plan a large transfer', content: largeFiles },
		{ id: 'restart', title: 'Restart or resume a transfer', content: restart },
		{ id: 'tailnet', title: 'When to use Tailnet Mode', content: tailnet }
	];
</script>

<svelte:head>
	<title>Send, receive and restart large transfers — RavenGate</title>
	<meta name="description" content="Invite someone to receive files, check the connection together and save the files. Find out how to plan a large transfer or resume after an interruption." />
</svelte:head>

<Guide label="How it works" title="Your first transfer"
	description="You both need to sign in and stay online. Keep both tabs open until the transfer finishes."
	sections={sections.map(({ id, title }) => [id, title])}>
	{#each sections as section}
		<h2 id={section.id}>{section.title}</h2>
		{@render section.content()}
	{/each}
</Guide>

{#snippet sample()}
	<SampleFile />
{/snippet}

{#snippet send()}
	<p>{#if siteBase}Open this website on both devices. <a href={siteBase + '/login'}>Sign in</a> with a different test account on each device. Use sample files for this trial.{:else}Both people need a beta invitation. <a href={siteBase + '/login'}>Sign in</a> with the email address your organiser invited. If you’re registering by email, choose <strong>Create account</strong> and follow the link in the verification email.{/if}</p>
	<ol>
		<li>Choose <strong>Send files</strong>. You can select files or a folder now or after you connect.</li>
		<li>Choose <strong>Create invitation</strong>, then <strong>Copy invitation</strong>.</li>
		<li>Send the full link privately to one person. Wait for them to request access.</li>
		<li>Check the verified email address on the request. Choose <strong>Approve</strong> only if you recognise it. Choose <strong>Decline</strong> for an unexpected request.</li>
	</ol>
	<p>Sent the link to the wrong person? Choose <strong>Replace invitation</strong> or <strong>Close share</strong>. The link expires after 24 hours or sooner if you close the share or finish the transfer.</p>
	{#if !siteBase}
		<details>
			<summary>Using Apple’s Hide My Email?</summary>
			<p>Ask your organiser to invite the relay address Apple provides. Use the same sign-in method each time you return.</p>
		</details>
	{/if}
{/snippet}

{#snippet receive()}
	<ol>
		<li>Open the sender’s link and sign in if asked. If you’ve already opened RavenGate, choose <a href={siteBase + '/join'}>Receive files</a>, paste the full link into <strong>Invitation link</strong> and choose <strong>Check invitation</strong>.</li>
		<li>Check the sender’s verified email address. If you don’t recognise it, stop.</li>
		<li>Choose <strong>Request access</strong>. The sender will see your verified email address. Keep the tab open while you wait for approval.</li>
	</ol>
{/snippet}

{#snippet verify()}
	<p>After approval, each device shows an eight-character code. You have 10 minutes to compare the two codes. The join code in the invitation is different.</p>
	<p>Email the other person at an address you already trust. RavenGate never sends this email.</p>
	<ul>
		<li><strong>If all eight characters match</strong>, both of you choose <strong>Codes match</strong>.</li>
		<li><strong>If any character differs</strong>, choose <strong>Codes differ</strong> and stop. The sender must approve the next attempt. Three mismatches lock the share.</li>
	</ul>
{/snippet}

{#snippet save()}
	<p><strong>Sender</strong> — Choose the files if you haven’t already, then choose <strong>Send files</strong>. Keep the originals unchanged until the recipient confirms that everything arrived.</p>
	<p><strong>Recipient</strong> — Check the file names and sizes. Only accept files from someone you trust.</p>
	<ul>
		<li><strong>Accept to folder</strong> lets you choose where to save the files. Use this option for large transfers or if you might need to resume. It’s available in supported browsers.</li>
		<li><strong>Accept files</strong> keeps the files in memory until you download them. The limit is 2 GiB in total, and your device may run out of memory sooner. Refreshing the page loses progress.</li>
	</ul>
	<p>The receiving browser checks each file against the original. If you chose a folder, it also checks the temporary file and the saved copy. Wait for <strong>Transfer complete</strong>. If confirmation is pending, choose <strong>Retry confirmation</strong> when you’re back online.</p>
	<p>If you chose <strong>Accept files</strong>, download each file or choose <strong>Download all as ZIP</strong> before leaving the page. Your browser needs extra memory to make the ZIP.</p>
	<p><a href={siteBase + '/verify'}>Check a saved copy yourself →</a></p>
{/snippet}

{#snippet browsers()}
	<ul>
		<li><strong>Chrome or Edge on a computer</strong> — Use a normal browser window and allow folder access for large transfers and recovery.</li>
		<li><strong>Firefox</strong> — Save individual downloads before closing the tab. If you refresh, you may need to start again.</li>
		<li><strong>Safari and mobile browsers</strong> — Keep the tab in view and the screen unlocked. Switching apps can stop the transfer. Memory is limited, so use a computer for large projects.</li>
	</ul>
{/snippet}

{#snippet largeFiles()}
	<p>Plug both devices into power and <a href={siteBase + '/test-network'}>check your connection</a>. Use a stable network and choose <strong>Accept to folder</strong> on the receiving computer for multi-gigabyte transfers.</p>
	<h3>How much space do I need?</h3>
	<p>Allow roughly twice the total file size on the receiving drive for the files and a temporary copy. Check free space on the drive itself. The browser’s storage estimate can be different.</p>
	<h3>How long will it take?</h3>
	<p>At a steady 100 Mbps, 100 GB takes at least 2 hours 13 minutes. At 10 Mbps it takes over 22 hours. The slower of the sender’s upload and the recipient’s download sets the pace. Allow extra time for saving and checking the files.</p>
	<p>Each sign-in lasts up to eight hours. Split longer jobs into smaller batches. You can send up to 1,000 files per invitation, but long folder paths or large file lists may need smaller batches.</p>
	<h3 id="project-folders">How should I prepare the files?</h3>
	<ul>
		<li><strong>Project folders.</strong> Put the project and its linked media in one folder. Choose the folder in desktop Chrome or Edge, or zip it first. For smaller transfers, the recipient can use <strong>Download all as ZIP</strong> to keep the folder structure.</li>
		<li><strong>Video rushes and audio.</strong> Select the whole camera card folder to keep its structure. RavenGate sends the original footage, WAV masters or stems without re-encoding them.</li>
		<li><strong>ZIP files and disc images.</strong> Send the ZIP, ISO or DMG as a single file. Wait for the file check before unpacking an archive or mounting a disc image. Only open files from someone you trust.</li>
	</ul>
{/snippet}

{#snippet restart()}
	<h3>Pause a transfer</h3>
	<p>The sender can choose <strong>Pause</strong>, then <strong>Resume</strong> when ready. Keep both tabs open. To keep working while the files travel, lower the upload limit instead.</p>
	<h3 id="connection">The connection drops</h3>
	<p>Keep both tabs open. RavenGate tries to reconnect up to three times in 30 seconds. Compare the new codes before continuing.</p>
	<p>If you still can’t connect, <a href={siteBase + '/test-network'}>test both networks</a>. A workplace firewall can block direct transfers. Try a trusted network that allows them and choose <strong>Try again</strong> on both devices. RavenGate doesn’t provide a fallback relay.</p>
	<h3>You closed or refreshed a tab</h3>
	<ol>
		<li>Return with the same browser profile and account. In the <a href={siteBase + '/app'}>workspace</a>, find <strong>Recent transfers</strong> and choose <strong>Reopen</strong>. If you’re still waiting for approval, use the original link and request access again if asked.</li>
		<li>Compare the new codes. The sender may need to select the original files again.</li>
		<li>On the receiving device, choose <strong>Resume in previous folder</strong> and allow access. RavenGate checks the saved parts before resuming.</li>
	</ol>
	<p>If you can’t access that folder or the browser has lost the saved progress, restart in a new folder. You may need a new invitation.</p>
	<h3>Approval has expired</h3>
	<p>The link can last 24 hours, but approval can expire after 10 minutes without a check-in from a device, or sooner during reconnection. Start a new transfer in a new folder. The incomplete copy stays on the receiving device.</p>
	<h3>A file fails its check</h3>
	<p>Don’t use the incomplete copy. Leave any folder marked <strong>INCOMPLETE</strong> alone. Check the original file and free space on the receiving drive, then send the affected files again. If the problem continues, <a href={siteBase + '/support'}>get help</a>.</p>
{/snippet}

{#snippet tailnet()}
	<p>Leave this off for ordinary transfers. If a workplace network blocks the connection, Tailnet Mode may help when both devices already belong to the same private Tailscale network, called a tailnet.</p>
	<p><strong>Tailscale may relay encrypted files through its servers.</strong> The browser chooses the route. Tailnet Mode can’t force it to use Tailscale or guarantee a direct connection. If you can’t use a third-party relay, use a trusted network that allows a direct connection without Tailscale.</p>
	<ol>
		<li>Follow your organisation’s network policy. Open Tailscale on both devices and check that both appear online in the same tailnet.</li>
		<li>The sender selects <strong>Use Tailnet Mode</strong>. To check your device against the Tailscale list, paste its Tailscale address into the optional field. The address stays on this screen.</li>
		<li>The sender confirms the relay notice before creating the invitation. The recipient confirms it before requesting access.</li>
		<li>The sender checks the recipient’s address and approves the request. Both people then compare the short codes.</li>
	</ol>
	<p>To change this setting, close the share and create a new invitation. <a href="https://tailscale.com/docs/reference/derp-servers" rel="noreferrer">How Tailscale’s DERP relays work</a>.</p>
	<p><a href={siteBase + '/technical'}>How the files travel →</a></p>
{/snippet}

<style>
	summary { cursor: pointer; color: var(--accent-dark); font-weight: 650; padding-block: .5rem; }
	summary:hover { text-decoration: underline; }
</style>
