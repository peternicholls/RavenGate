<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	let { consent = $bindable(false) }: { consent: boolean } = $props();
	let address = $state('');
</script>

<section aria-label="Tailnet pre-flight">
	<p class="notice">Tailnet Mode improves the chance of direct connection when both parties are on Tailscale, but cannot guarantee it. If Tailscale falls back to a DERP relay, your file bytes may transit Tailscale infrastructure. For guaranteed direct transfer with no relays, both parties must be on the same LAN or have open network paths.</p>
	<a href={siteBase + '/help#tailnet'} target="_blank" rel="noreferrer">Read the Tailnet user guide ↗</a>
	<ol>
		<li>Check that both devices are signed in to the same tailnet.</li>
		<li>Confirm that each device appears online in Tailscale. Your browser chooses the network path.</li>
	</ol>
	<label class="field">Tailscale address for comparison (optional)
		<input placeholder="Paste an address here" maxlength="64" autocomplete="off" spellcheck="false" bind:value={address} />
	</label>
	<p>Kept on this screen only. Compare it with the address in your Tailscale device list.</p>
	<label class="check"><input type="checkbox" bind:checked={consent} /> Both devices are on our tailnet and I understand the relay risk.</label>
</section>
<style>
	section { margin-block: 1rem; font-size: .92rem; }
	ol { padding-left: 1.4rem; line-height: 1.6; }
	.field + p { color: var(--muted); margin-top: .4rem; font-size: .82rem; }
	.check { display: flex; align-items: flex-start; gap: .7rem; line-height: 1.45; font-weight: 600; }
	input[type=checkbox] { flex-shrink: 0; width: 1.1rem; height: 1.1rem; margin: .1rem 0; accent-color: var(--accent); }
</style>
