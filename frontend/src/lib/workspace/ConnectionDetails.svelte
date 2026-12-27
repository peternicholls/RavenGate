<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import type { ConnectionInfo } from '../connect/controller';
	import { bytes } from './display';
	let { inspect, tailnet }: { inspect: () => Promise<ConnectionInfo | null>; tailnet: boolean } = $props();
	let open = $state(false);
	let info = $state.raw<ConnectionInfo | null | undefined>(undefined);
	const labels = {
		host: 'Direct device connection',
		discovered: 'Direct connection via a discovered address',
		relay: 'Relay detected. Transfer stopped.',
		unknown: 'Route unavailable'
	};
	$effect(() => {
		if (!open) return;
		let active = true;
		const update = async () => {
			const next = await inspect().catch(() => null);
			if (active) info = next;
		};
		void update();
		const timer = setInterval(update, 2000);
		return () => { active = false; clearInterval(timer); };
	});
</script>
<details bind:open>
	<summary>Connection details</summary>
	{#if info === undefined}
		<p>Reading connection information…</p>
	{:else if !info}
		<p>No live connection information is available.</p>
	{:else}
		<dl>
			<dt>Encryption</dt><dd>{info.dtls === 'connected' ? 'DTLS connected' : 'Not reported by this browser'}</dd>
			<dt>WebRTC route</dt><dd>{labels[info.path]}</dd>
			<dt>Sent</dt><dd>{info.sentBytes === null ? 'Unavailable' : bytes(info.sentBytes)}</dd>
			<dt>Received</dt><dd>{info.receivedBytes === null ? 'Unavailable' : bytes(info.receivedBytes)}</dd>
		</dl>
		<p>Live figures from your browser include connection traffic. They can differ from file sizes.</p>
		{#if tailnet}<p>Tailscale may still use a DERP relay. Your browser cannot see the underlying route.</p>{/if}
	{/if}
	<a href={siteBase + '/technical#inspect'} target="_blank" rel="noreferrer">How to check independently ↗</a>
</details>
<style>
	details { margin-block: 1rem; font-size: .95rem; }
	summary { padding: .7rem 0; cursor: pointer; color: var(--accent-dark); font-weight: 640; }
	dl { margin: .5rem 0 1rem; display: grid; grid-template-columns: minmax(6rem, .8fr) 1.5fr; gap: .65rem; }
	dt { color: var(--muted); }
	dd { margin: 0; font-variant-numeric: tabular-nums; }
</style>
