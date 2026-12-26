<!-- RAVENGATE-SIGNALING-TEST-PAGE: must never appear in a production build. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { SignalingClient, type SendableType, type SendOutcome, type Status } from '#lib/signaling/client.ts';
	import { describeEnd, describeError, describeRefusal, describeWarning } from '#lib/signaling/errors.ts';
	import type { Role } from '#lib/signaling/protocol.ts';
	import { createTabs } from '#lib/signaling/tabs.ts';

	interface Applied {
		type: string;
		msg_id: string;
		text: string;
	}

	let role = $state<Role>('sender');
	let share = $state('');
	let subject = $state('');
	let status = $state<Status>('waiting');
	let code = $state('');
	let codeInput = $state('');
	let pending = $state<string[]>([]);
	let approved = $state(false);
	let setupComplete = $state(false);
	let applied = $state<Applied[]>([]);
	let offers = $state<number[]>([]);
	let notice = $state('');
	let error = $state('');
	let attempt = $state(1);
	let replaced = $state(false);
	let connected = $state(false);
	let client = $state.raw<SignalingClient>();

	onMount(() => {
		// The fragment is never sent to a server, so the principal stays out of every log.
		const values = new URLSearchParams(location.hash.slice(1));
		const token = values.get('principal');
		if (!token) {
			error = 'Open this page with a link from: scripts/acceptance-local.sh principals';
			return;
		}
		const claims = JSON.parse(atob(token.split('.')[0].replaceAll('-', '+').replaceAll('_', '/')));
		role = claims.role;
		share = claims.share_id;
		subject = claims.subject;

		client = new SignalingClient({
			shareId: share,
			role,
			principal: () => `Bearer ${token}`,
			pollOnly: values.get('method') === 'poll',
			tabs: createTabs(`${share}:${role}:${subject}`),
			onStatus: (next) => (status = next),
			onState: (next) => {
				pending = next.pending_request_ids ?? pending;
				approved = next.approved_request_id !== null;
				setupComplete = next.setup_complete;
				attempt = next.negotiation;
			},
			onMessage: (envelope) => {
				applied.push({
					type: envelope.type,
					msg_id: envelope.msg_id,
					text: JSON.stringify(envelope.payload)
				});
				if (envelope.type === 'share_request' && !pending.includes(envelope.payload.request_id)) {
					pending.push(envelope.payload.request_id);
				}
				if (envelope.type === 'share_approved') approved = true;
				attempt = client?.attempt ?? attempt;
			},
			onOfferNeeded: async (next) => {
				offers.push(next);
				attempt = next;
				await send('sdp_offer', { sdp: `synthetic offer ${next}` });
			},
			onControl: (control) => {
				replaced = control.type === 'replaced';
				if (control.type === 'restart') attempt = client?.attempt ?? attempt;
				if (control.type === 'share_locked') notice = 'New joins are blocked until you sign in again.';
				if (control.type === 'peer_left') {
					notice = 'The other person left.';
					if (control.request_id) pending = pending.filter((id) => id !== control.request_id);
					approved = false;
				}
			},
			onWarning: (warning) => (notice = describeWarning(warning)),
			onEnd: (reason) => (notice = describeEnd(reason)),
			onError: (reason) => (error = describeError(reason))
		});
		Object.assign(window, { ravengate: client });
		return () => client?.stop();
	});

	async function send(type: SendableType, payload: object = {}): Promise<SendOutcome | undefined> {
		const outcome = await client?.send(type, payload as never);
		if (outcome?.status === 'refused') notice = describeRefusal(outcome.refusal);
		return outcome;
	}

	function connect() {
		connected = true;
		client?.start();
	}

	async function create() {
		const outcome = await send('share_created');
		if (outcome?.status !== 'accepted') return;
		code = String(outcome.result.code ?? '');
		connect();
	}

	async function join() {
		notice = '';
		const outcome = await send('share_join', { code: codeInput.trim() });
		if (outcome?.status === 'accepted') connect();
	}

	async function decide(type: 'share_approved' | 'share_rejected', request: string) {
		const outcome = await send(type, { request_id: request });
		if (outcome?.status !== 'accepted') return;
		pending = type === 'share_approved' ? [] : pending.filter((id) => id !== request);
		if (type === 'share_approved') approved = true;
	}
</script>

<svelte:head><title>Signaling test page</title></svelte:head>

<main>
	<h1>Signaling test page</h1>
	<p>
		You are the <strong data-testid="role">{role}</strong> ({subject}). Connection:
		<strong data-testid="status">{status}</strong>. Setup attempt:
		<strong data-testid="attempt">{attempt}</strong>.
	</p>

	{#if error}<p role="alert" data-testid="error">{error}</p>{/if}
	<p role="status" data-testid="notice">{notice}</p>
	{#if replaced && !error}
		<p>
			Another tab or browser is using this share.
			<button onclick={() => client?.useThisTab()}>Use this tab</button>
		</p>
	{:else if status === 'following' && connected}
		<p>
			Another tab is connected and shares its messages with this one.
			<button onclick={() => client?.useThisTab()}>Use this tab</button>
		</p>
	{/if}

	<fieldset disabled={!client || status === 'stopped'}>
		<legend>Share</legend>
		{#if role === 'sender'}
			<button onclick={create}>Create share</button>
			{#if code}<p>Join code: <output data-testid="code">{code}</output></p>{/if}
			{#each pending as request (request)}
				<p>
					Join request {request.slice(0, 8)}
					<button onclick={() => decide('share_approved', request)}>Approve</button>
					<button onclick={() => decide('share_rejected', request)}>Reject</button>
				</p>
			{/each}
		{:else}
			<label>Join code <input bind:value={codeInput} autocomplete="off" /></label>
			<button onclick={join}>Ask to join</button>
		{/if}
		<button onclick={connect} disabled={connected}>Reconnect</button>
		<button onclick={() => client?.leave()}>Leave</button>
	</fieldset>

	<fieldset disabled={!client || status === 'stopped'}>
		<legend>Setup messages</legend>
		{#if role === 'receiver'}
			<button onclick={() => send('sdp_answer', { sdp: `synthetic answer ${attempt}` })}>Send answer</button>
		{/if}
		<button onclick={() => client?.sendCandidates([{ candidate: `synthetic ${role}` }])}>
			Send candidate
		</button>
		<button onclick={() => send('sas_confirm', { confirmed: true })}>Confirm match</button>
		{#if role === 'receiver'}
			<button onclick={() => send('transfer_complete')}>Report completion</button>
		{/if}
		<button onclick={() => send('ping')}>Ping</button>
	</fieldset>

	<!-- Phase 004 makes real direct connections. Until then these stand in for the browser's own events. -->
	<fieldset disabled={!client || status === 'stopped'}>
		<legend>Direct connection</legend>
		<button onclick={() => client?.directConnected(attempt)}>Connected directly</button>
		<button onclick={() => client?.directLost(attempt)}>Direct connection lost</button>
	</fieldset>

	<p>
		Approved: <span data-testid="approved">{approved}</span>. Setup complete at last state:
		<span data-testid="complete">{setupComplete}</span>. Offers made:
		<span data-testid="offers">{offers.join(',')}</span>
	</p>

	<h2>Messages applied</h2>
	<ol data-testid="applied">
		<!-- Keyed by place, so that a message applied twice is shown twice. -->
		{#each applied as item, index (index)}
			<li data-type={item.type} data-id={item.msg_id}><code>{item.type}</code> {item.text}</li>
		{/each}
	</ol>
</main>

<style>
	main {
		max-width: 48rem;
		margin: 2rem auto;
		padding: 0 1rem;
		font-family: system-ui, sans-serif;
		line-height: 1.5;
	}
	fieldset {
		margin: 1rem 0;
	}
	button {
		min-height: 2.25rem;
		margin: 0.25rem 0.25rem 0.25rem 0;
	}
	[role='alert'] {
		padding: 0.75rem;
		border: 2px solid #b00020;
	}
	li {
		overflow-wrap: anywhere;
	}
</style>
