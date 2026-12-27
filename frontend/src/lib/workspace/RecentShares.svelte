<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '../account';
	import type { Pointer } from './invite';
	import Tailnet from './Tailnet.svelte';

	interface Share extends Pointer {
		expiresAt: number;
		status: 'open' | 'closed';
		approved: boolean;
		completed: boolean;
		locked: boolean;
		tailnet: boolean;
	}

	let { onopen, busy }: { onopen: (share: Pointer) => void; busy: boolean } = $props();
	let rows = $state.raw<Share[]>([]);
	let loading = $state(true);
	let problem = $state('');
	let trigger: HTMLButtonElement | null = null;
	function safe(node: HTMLElement) { queueMicrotask(() => node.focus()); }
	let closing = $state('');
	let resumeTailnet = $state('');
	let consent = $state(false);
	let expanded = $state(false);
	let active = $derived(rows.filter((share) => share.status === 'open'));
	let finished = $derived(rows.filter((share) => share.status === 'closed' && share.completed));
	const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

	async function load() {
		loading = true;
		problem = '';
		try { rows = (await api<{ shares: Share[] }>('/api/shares')).shares; }
		catch { rows = []; problem = 'Recent invitations are unavailable. Try refreshing this list.'; }
		finally { loading = false; }
	}

	async function close(id: string) {
		loading = true;
		try {
			await api('/api/shares/' + id + '/action', { action: 'close' });
			closing = '';
			await load();
		} catch { problem = 'The invitation could not be closed. Refresh the list and try again.'; }
		finally { loading = false; }
	}

	onMount(() => {
		void load();
		const focus = () => { if (!loading) void load(); };
		window.addEventListener('focus', focus);
		return () => window.removeEventListener('focus', focus);
	});
</script>


	<section aria-label="Recent transfers">
		<header>
			<h2>Recent transfers</h2>
			<button class="plain" disabled={busy || loading} onclick={load}>Refresh list</button>
		</header>
		{#if loading}<p role="status">Loading transfers…</p>
		{:else if !problem && !active.length && !finished.length}<p>No recent transfers.</p>{/if}
		{#if problem}<p class="notice" role="status">{problem}</p>{/if}
		{#if active.length}
			<p>Reopen a transfer with the original account. Both people must confirm a new short code before files can resume.</p>
			<ul>
				{#each active as share (share.shareId)}
					<li>
						<div class="line">
							<div>
								<strong>{share.role === 'sender' ? 'Sending' : 'Receiving'} · {share.shareId.slice(0, 8)}</strong>
								<small>{share.locked ? 'Locked' : share.approved ? 'Approved' : 'Invitation open'}{share.tailnet ? ' · Tailnet' : ''} · Expires {format.format(share.expiresAt)}</small>
							</div>
							<div class="actions" role="group" aria-label={share.role + ' · ' + share.shareId.slice(0, 8) + ' · expires ' + format.format(share.expiresAt)}>
								<button class="button secondary" disabled={busy || loading} onclick={() => {
									closing = '';
									if (share.tailnet) { resumeTailnet = share.shareId; consent = false; }
									else onopen(share);
								}}>Reopen</button>
								{#if share.role === 'sender'}
									<button class="plain" disabled={busy || loading} onclick={(event) => {
										resumeTailnet = '';
										consent = false;
										trigger = event.currentTarget;
										closing = share.shareId;
									}}>Close</button>
								{/if}
							</div>
						</div>
						{#if closing === share.shareId}
							<p>Close sending invitation <strong>{share.shareId.slice(0, 8)}</strong> and end its connection?</p>
							<div class="actions">
								<button class="button primary" disabled={loading} onclick={() => close(share.shareId)}>Close invitation</button>
								<button class="plain" {@attach safe} onclick={() => { closing = ''; trigger?.focus(); }}>Keep open</button>
							</div>
						{:else if resumeTailnet === share.shareId}
							<Tailnet bind:consent />
							<button class="button primary" disabled={busy || loading || !consent} onclick={() => onopen(share)}>Continue with Tailnet</button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if finished.length}
			<details bind:open={expanded}>
				<summary>Completed from recent invitations ({finished.length})</summary>
				<p>The recipient reported that all files matched. No file names or contents are stored here.</p>
				<ul>
					{#each finished as share (share.shareId)}
						<li><strong>{share.role === 'sender' ? 'Sent' : 'Received'} · {share.shareId.slice(0,8)}</strong>
							<small>Invitation created {format.format(share.expiresAt - 86_400_000)} · Completion confirmed</small></li>
					{/each}
				</ul>
			</details>
		{/if}
	</section>
<style>
	section { margin-top: 2.5rem; padding-top: 1.75rem; border-top: 1px solid var(--line); }
	header,.line { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: .4rem; }
	header h2 { margin-bottom: 0; font-size: 1.7rem; }
	ul { list-style: none; padding: 0; margin: .8rem 0; max-height: 25rem; overflow: auto; }
	li { border-top: 1px solid var(--line); padding: .8rem 0; }
	small { display: block; margin-top: .25rem; line-height: 1.5; color: var(--muted); }
	summary { cursor: pointer; color: var(--accent-dark); font-weight: 600; min-height: 2.75rem; padding-block: .7rem; }
	.line .button { min-height: 44px; padding: .5rem .9rem; }
	p { font-size: .95rem; margin: .5rem 0; }
</style>
