<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { getSession, watchSession, needsSignOut, type Session } from '#lib/account.ts';
	import { ConnectController, type ConnectSnapshot } from '#lib/connect/controller.ts';
	import { browserSupport } from '#lib/workspace/display.ts';
	import { inviteLink, parseInvite, readPointer, savePointer, takeInvite, type Invitation, type Pointer } from '#lib/workspace/invite.ts';
	import { stepFocus } from '#lib/workspace/stepFocus.ts';
	import ChooseFiles from '#lib/workspace/ChooseFiles.svelte';
	import Tailnet from '#lib/workspace/Tailnet.svelte';
	import TailnetHelp from '#lib/workspace/TailnetHelp.svelte';
	import RecentShares from '#lib/workspace/RecentShares.svelte';
	import ConnectionDetails from '#lib/workspace/ConnectionDetails.svelte';
	import { pruneRecovery } from '#lib/transfer/checkpoint.ts';
	import TransferPanel from '#lib/workspace/TransferPanel.svelte';
	import { TransferController, type TransferSnapshot } from '#lib/transfer/index.ts';
	import './workspace.css';

	let user = $state<Session['user']>(null);
	let support = $state<ReturnType<typeof browserSupport>>();
	let controller = new ConnectController();
	let engine = $state.raw<TransferController | null>(null);
	let transfer = $state.raw<TransferSnapshot | null>(null);
	let currentChannel: RTCDataChannel | undefined;
	let engineShare: string | null = null;
	let connection = $state.raw<ConnectSnapshot>(controller.snapshot());
	let files = $state.raw<File[]>([]);
	let mode = $state<'send' | 'receive'>('send');
	let tailnet = $state(false);
	let consent = $state(false);
	let invitation = $state('');
	let prepared = $state<{ invite: Invitation; senderEmail: string; tailnet: boolean } | null>(null);
	let busy = $state(false);
	let problem = $state('');
	let warning = $state('');
	let copied = $state(false);
	let pendingAction = $state<'close' | 'regenerate' | 'replace' | null>(null);
	let origin = $state('');
	let loading = $state(true);
	let disposed = false;
	let stopSession: (() => void) | undefined;
	let unsubscribe: (() => void) | undefined;
	let link = $derived(connection.joinCode && connection.shareId ? inviteLink(origin, connection.shareId, connection.joinCode) : '');
	let sender = $derived(connection.role === 'sender');
	let ended = $derived(connection.phase === 'closed' || connection.phase === 'rejected');
	let setup = $derived(connection.phase === 'idle' || connection.phase === 'creating');
	let comparing = $derived(connection.phase === 'compare' && !!connection.sas);
	let verified = $derived(connection.phase === 'verified');
	let finished = $derived(transfer?.phase === 'complete' || transfer?.phase === 'cancelled' || transfer?.phase === 'failed');
	let progress = $derived(transfer?.phase === 'complete' ? 4 : verified ? 3 : comparing ? 2 : setup ? 0 : 1);
	let invitationError = $derived(setup && mode === 'receive' && !prepared && problem);
	let notice = $derived(problem || (finished ? null : connection.error));

	function persist(pointer: Pointer | null) {
		if (!user) return;
		try { savePointer(sessionStorage, user.id, pointer); }
		catch { warning = 'Temporary storage is blocked. Keep this tab open until the transfer finishes.'; }
	}

	function dropEngine() {
		engine?.dispose();
		engine = null;
		transfer = null;
		currentChannel = undefined;
		engineShare = null;
	}

	function beginTransfer(state: ConnectSnapshot) {
		const verifiedPeer = controller.getVerifiedChannel();
		if (!user || !verifiedPeer || !state.role || !state.shareId || currentChannel === verifiedPeer.channel) return;
		if (engine && engineShare === state.shareId && transfer?.phase === 'reconnecting') {
			currentChannel = verifiedPeer.channel;
			void engine.replaceConnection(verifiedPeer).catch(() => { problem = 'This transfer could not be recovered.'; });
			return;
		}
		dropEngine();
		const owner = controller;
		const current = () => {
			if (disposed || owner !== controller || !owner.getVerifiedChannel()) throw new Error('The verified connection has ended.');
		};
		const active = new TransferController({
			role: state.role, connection: verifiedPeer, recovery: { shareId: state.shareId, identity: user.id },
			onManifestAccepted: async () => { current(); await owner.acceptManifest(); current(); },
			onComplete: async () => { current(); await owner.complete(); },
			onCompletionStatus: () => owner.completionStatus()
		});
		engine = active;
		engineShare = state.shareId;
		currentChannel = verifiedPeer.channel;
		active.subscribe((snapshot) => {
			if (disposed || active !== engine) return;
			transfer = snapshot;
			if (snapshot.phase === 'transferring' || snapshot.phase === 'complete') warning = '';
			if (snapshot.phase === 'complete') {
				persist(null);
				files = [];
			} else if (snapshot.storageBlocked) {
				// Closing this channel starts a fresh trust check. Keep the approval
				// and the last good checkpoint, never an uncommitted write.
				warning = snapshot.error + ' Compare the new codes before resuming. If the saved folder is unavailable, restart in a new folder.';
				dropEngine();
			} else if (snapshot.phase === 'failed' || snapshot.phase === 'cancelled') {
				persist(null);
				// A terminal file failure must not be replaced with a network
				// reconnect prompt when closing the channel fires a loss event.
				unsubscribe?.();
				void owner.close().catch(() => {
					if (active === engine) warning = 'The connection ended locally. Check Recent transfers before reusing this invitation.';
				}).finally(() => owner.dispose());
			}
		});
		void active.prepareRecovery().catch(() => {
			if (active === engine) warning = 'Previous progress could not be read. Restart the files from the beginning.';
		});
	}

	function subscribe() {
		unsubscribe = controller.subscribe((state) => {
			if (disposed) return;
			connection = state;
			if (state.phase === 'verified') {
				try { beginTransfer(state); }
				catch { problem = 'Could not open the verified connection. Close the share and try again.'; }
			} else if (engine && !state.transferCompleted && transfer?.phase !== 'complete' &&
				(state.role === null || engineShare !== state.shareId || state.phase === 'rejected' ||
					state.phase === 'approval' || state.phase === 'failed' || state.phase === 'closed')) {
				dropEngine();
			}
			if (state.phase === 'closed' || state.phase === 'rejected') persist(null);
			else if (state.shareId && state.role && state.phase !== 'failed' && transfer?.phase !== 'complete') {
				persist({ shareId: state.shareId, role: state.role });
			}
		});
	}

	async function perform(operation: () => Promise<void>) {
		if (busy) return;
		busy = true;
		problem = '';
		pendingAction = null;
		try { await operation(); }
		catch (error) { problem = error instanceof Error ? error.message : 'Could not continue. Please try again.'; }
		finally { busy = false; }
	}

	function signOut() {
		disposed = true;
		user = null;
		files = [];
		dropEngine();
		controller.dispose();
		problem = 'Access ended. This tab is disconnected.';
		if (!needsSignOut()) location.replace(siteBase + '/login');
		else {
			// A different tab may be completing logout. Navigation must not abort our own POST.
			const finishedLogout = (event: StorageEvent) => {
				if (event.key === 'ravengate-logout-pending' && !event.newValue) {
					window.removeEventListener('storage', finishedLogout);
					location.replace(siteBase + '/login');
				}
			};
			window.addEventListener('storage', finishedLogout);
		}
	}

	async function initialise() {
		support = browserSupport();
		origin = location.origin + siteBase;
		const session = await getSession();
		if (disposed) return;
		if (!session.user) {
			await goto(siteBase + '/login', { replaceState: true });
			return;
		}
		user = session.user;
		stopSession = watchSession(user.expiresAt, signOut);
		subscribe();
		void pruneRecovery().catch(() => { warning = 'Recovery storage is unavailable. Refreshing may lose progress.'; });
		loading = false;
		let restore: Pointer | null = null;
		try {
			const invite = takeInvite(sessionStorage, origin);
			const receive = sessionStorage.getItem('ravengate.mode') === 'receive';
			sessionStorage.removeItem('ravengate.mode');
			if (invite || receive) {
				mode = 'receive';
				if (invite) invitation = inviteLink(origin, invite.shareId, invite.code);
			} else restore = readPointer(sessionStorage, user.id);
		} catch {
			warning = 'Temporary storage is unavailable. Keep this tab open and paste your invitation here if needed.';
		}
		if (!support.available) return;
		if (invitation) await preview();
		else if (restore) {
			mode = restore.role === 'sender' ? 'send' : 'receive';
			await controller.restore(restore.shareId, restore.role);
		}
	}

	onMount(() => {
		void perform(initialise).finally(() => { if (!disposed) loading = false; });
		return () => {
			disposed = true;
			unsubscribe?.();
			stopSession?.();
			dropEngine();
			controller.dispose();
		};
	});

	async function preview() {
		const invite = parseInvite(invitation, origin);
		if (!invite) throw new Error('Paste the full invitation link. The short code is for comparison.');
		const details = await controller.prepareJoin(invite.shareId, invite.code);
		consent = false;
		prepared = { invite, ...details };
	}

	async function join() {
		if (!prepared) return;
		await controller.join(prepared.invite.shareId, prepared.invite.code, consent);
		prepared = null;
		invitation = '';
	}

	function switchMode(next: 'send' | 'receive') {
		mode = next;
		consent = false;
		tailnet = false;
		prepared = null;
		problem = '';
	}

	let trigger: HTMLElement | null = null;
	let triggerLabel = '';
	function ask(action: NonNullable<typeof pendingAction>, button: HTMLElement) {
		trigger = button;
		triggerLabel = button.textContent.trim();
		pendingAction = action;
	}
	async function dismiss() {
		pendingAction = null;
		await tick();
		if (trigger?.isConnected) trigger.focus();
		else Array.from(document.querySelectorAll<HTMLButtonElement>('.primary-work button'))
			.find(button => button.textContent.trim() === triggerLabel)?.focus();
	}
	function focusSafe(node: HTMLElement) {
		void tick().then(() => node.focus());
	}

	function reset() {
		unsubscribe?.();
		dropEngine();
		controller.dispose();
		controller = new ConnectController();
		persist(null);
		subscribe();
		pendingAction = null;
		copied = false;
		files = [];
		invitation = '';
		warning = '';
		switchMode('send');
	}

	async function copy(value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
			setTimeout(() => { copied = false; }, 3000);
		} catch { problem = 'Select the invitation link and copy it using your browser.'; }
	}

	async function leaveTransfer() {
		reset();
	}

	async function enact(action: 'close' | 'regenerate' | 'replace') {
		if (action === 'close') await controller.close();
		if (action === 'regenerate') await controller.regenerate();
		if (action === 'replace') await controller.replace();
		copied = false;
	}
</script>

<svelte:head>
	<title>Transfer workspace — RavenGate</title>
	<meta name="robots" content="noindex,nofollow" />
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<main class="page-shell workspace">
	<div class="work-heading">
		<div><p class="eyebrow">Private beta</p><h1>Transfer workspace</h1></div>
		{#if user}<div class="account"><span class="eyebrow">Verified email</span><strong dir="auto">{user.email}</strong></div>{/if}
	</div>
	{#if loading}
		<p role="status">Checking your access…</p>
	{:else if !user}
		<p class="notice" role="alert">{problem || 'Sign in with your invited account to continue.'}</p>
		<a class="button primary" href={siteBase + '/login'}>Sign in</a>
	{:else if support}
		{#if support.warning}<p class="notice">{support.warning}</p>{/if}
		{#if warning}<p class="notice">{warning}</p>{/if}
		{#if !support.available}<a href={siteBase + '/help#browsers'}>Check browser support</a>{/if}
		{#if support.available}
			<div class="work-grid">
				<div class="primary-work" {@attach stepFocus}>
					{#if notice && !invitationError}<p class="notice" role="alert">{notice}</p>{/if}
					{#if setup}
						<div class="choice" role="group" aria-label="Transfer direction">
							<button aria-pressed={mode === 'send'} disabled={busy} onclick={() => switchMode('send')}><span aria-hidden="true">↗</span> Send files</button>
							<button aria-pressed={mode === 'receive'} disabled={busy} onclick={() => switchMode('receive')}><span aria-hidden="true">↙</span> Receive files</button>
						</div>
						{#if mode === 'send'}
							<p>Create a private link for one person. You can choose files now or after connecting.</p>
							<p>Both of you need to stay online. Keep this tab open until the transfer finishes.</p>
							<button class="button primary" disabled={busy || (tailnet && !consent)} onclick={() => perform(() => controller.create(tailnet))}>
								{busy ? 'Preparing…' : 'Create invitation'} <span aria-hidden="true">→</span>
							</button>
							<div class="tailnet-option">
								<label class="opt-in"><input type="checkbox" bind:checked={tailnet} onchange={() => consent = false} /> Use Tailnet Mode</label>
								<TailnetHelp />
							</div>
							{#if tailnet}<Tailnet bind:consent />{/if}
							<p class="direct">Some networks block direct transfers. <a target="_blank" aria-describedby="new-tab" rel="noreferrer" href={siteBase + '/test-network'}>Test your network</a></p>
							<ChooseFiles bind:files folders={support.folders} />
						{:else if !prepared}
							<h2>Receive files</h2>
							<p>Ask the sender for the transfer link. You’ll see their verified address before you request access.</p>
							<form onsubmit={(event) => { event.preventDefault(); void perform(preview); }}>
								<label class="field">Invitation link
									<input type="text" required aria-describedby={invitationError ? "invitation-error" : undefined} aria-invalid={!!invitationError} oninput={() => problem = ''} maxlength="1024" autocomplete="off" spellcheck="false" placeholder={origin + '/join#…'} bind:value={invitation} disabled={busy} />
								</label>
								{#if invitationError}<p id="invitation-error" class="notice" role="alert">{invitationError}</p>{/if}
									<button class="button primary" disabled={busy || !invitation.trim()}>{busy ? 'Checking…' : 'Check invitation'} <span aria-hidden="true">→</span></button>
							</form>
						{:else}
							<p class="eyebrow">Invitation from</p>
							<h2 class="person" dir="auto">{prepared.senderEmail}</h2>
							<p>Check that you know the sender. They’ll see your verified email address when you request access.</p>
							{#if prepared.tailnet}<Tailnet bind:consent />{/if}
							<div class="actions">
								<button class="button primary" disabled={busy || (prepared.tailnet && !consent)} onclick={() => perform(join)}>Request access</button>
								<button class="button secondary" disabled={busy} onclick={() => { prepared = null; invitation = ''; }}>Cancel</button>
							</div>
						{/if}
						{#if !prepared && !busy}
							<RecentShares {busy} onopen={(share) => perform(() => controller.restore(share.shareId, share.role))} />
						{/if}
					{:else if engine && transfer && (verified || connection.transferCompleted || finished)}
						<TransferPanel {engine} directory={support.directory} state={transfer} {sender} bind:files folders={support.folders} peer={connection.peer}
							onreset={(receive) => perform(async () => {
									await leaveTransfer();
									if (receive) switchMode('receive');
								})}
							oncancel={(button) => ask('close', button)} />
						{#if verified || connection.transferCompleted}
							<ConnectionDetails inspect={() => controller.connectionInfo()} tailnet={connection.tailnet} />
						{/if}
						{#if !finished}
							{#if pendingAction === 'close'}
								<div class="confirm-action">
									<p>Stop transferring and end this connection?</p>
									<div class="actions">
										<button class="button primary" disabled={busy} onclick={() => perform(async () => { engine?.cancel(); })}>Stop transfer</button>
										<button class="button secondary" {@attach focusSafe} onclick={dismiss}>Go back</button>
									</div>
								</div>
							{:else if transfer.phase === 'ready'}
								<button class="plain" onclick={(event) => ask('close', event.currentTarget)}>{sender ? 'Close share' : 'Leave share'}</button>
							{/if}
						{/if}
					{:else if ended}
						<p class="eyebrow">Session ended</p>
						<h2>{connection.phase === 'rejected' ? 'Request declined' : 'This share has ended'}</h2>
						<p>To connect again, start a fresh invitation.</p>
						<button class="button primary" onclick={reset}>Start again</button>
					{:else if connection.phase === 'failed'}
						<h2>Unable to connect</h2>
						{#if connection.error?.includes('peer-to-peer connections')}
							<p>Try a different trusted network, then reconnect.</p>
						{:else if connection.approvalId || connection.error?.includes('network')}
							<p>Direct connection could not be established. Your network may be blocking peer-to-peer connections.</p>
						{:else}
							<p>Check the invitation and your sign-in. If your invitation has expired, ask the sender for a new one.</p>
						{/if}
						<div class="actions">
							<button class="button primary" disabled={busy} onclick={() => connection.shareId ? perform(() => controller.retry()) : reset()}>Try again</button>
							<a class="button secondary" target="_blank" aria-describedby="new-tab" rel="noreferrer" href={siteBase + '/test-network'}>Test your network</a>
							<a href={siteBase + '/help#connection'} target="_blank" aria-describedby="new-tab" rel="noreferrer">What can I do?</a>
						</div>
						<button class="plain" onclick={reset}>Return to workspace</button>
					{:else}
						<section aria-label="Connect" class="connect">
							<p class="eyebrow">{sender ? 'Sending' : 'Receiving'} {connection.tailnet ? '· Tailnet Mode' : ''}</p>
							{#if connection.status === 'following' || connection.error?.includes('Another tab')}
								<h2>A different tab is active</h2>
								<button class="button primary" onclick={() => controller.useThisTab()}>Use this tab</button>
							{:else if connection.locked}
								<h2>Share locked</h2>
								<p>Repeated unsuccessful attempts have locked this invitation. The sender can unlock it or create a new one.</p>
								{#if sender}
									<button class="button primary" disabled={busy} onclick={() => perform(() => controller.unlock())}>Unlock share</button>
									<a class="plain" href={siteBase + '/auth/login/email'} data-sveltekit-reload>Sign in again</a>
								{/if}
							{:else if verified}
								<p role="status">Opening the verified connection…</p>
							{:else if comparing && connection.sas}
								<h2>Compare the short code</h2>
								<p>This is different from the join code. Use your own email account to compare this code with <strong dir="auto">{connection.peer}</strong>. Use an address you already trust. RavenGate never sends this code for you.</p>
								<output aria-label="Short code" class="short-code" data-testid="sas">{connection.sas.slice(0, 4)} {connection.sas.slice(4)}</output>
								{#if connection.localConfirmed}
									<p role="status">You confirmed. Waiting for the other person…</p>
								{:else}
									{#if connection.peerConfirmed}<p role="status">The other person has confirmed. Check your own code before continuing.</p>{/if}
									<div class="actions">
										<button class="button primary" disabled={busy} onclick={() => perform(() => controller.confirm(true))}>Codes match</button>
										<button class="button secondary" disabled={busy} onclick={() => perform(() => controller.confirm(false))}>Codes differ</button>
									</div>
								{/if}
							{:else if connection.phase === 'connecting'}
								<h2>Connecting…</h2>
								<p>Keep this tab open. Both browsers will show a short code to compare.</p>
							{:else if sender && connection.requests.length}
								<h2>Who can connect?</h2>
								<p>Approve only a verified address you recognise. One person can receive this share.</p>
								{#each connection.requests as request (request.requestId)}
									<div class="request" role="group" aria-label={request.email}>
										<strong id={request.requestId} dir="auto">{request.email}</strong>
										<div class="actions">
											<button class="button primary" disabled={busy} aria-describedby={request.requestId} onclick={() => perform(() => controller.approve(request.requestId))}>Approve</button>
											<button class="button secondary" disabled={busy} aria-describedby={request.requestId} onclick={() => perform(() => controller.reject(request.requestId))}>Decline</button>
										</div>
									</div>
								{/each}
							{:else if sender}
								<h2>Invite your recipient</h2>
								{#if link}
									<p>Share the full private link with one person. It includes the join code and expires in 24 hours or when this share closes.</p>
									<label class="field">Invitation link<input readonly value={link} onclick={(event) => event.currentTarget.select()} /></label>
									<div class="actions invite-actions">
										<button class="button primary" onclick={() => copy(link)}>{copied ? 'Link copied' : 'Copy invitation'}</button>
										<span role="status">{copied ? 'Invitation copied' : ''}</span>
									</div>
								{:else}
									<p>Your existing invitation is still active. You can replace it if you no longer have the original link.</p>
								{/if}
								<p class="waiting" role="status">Waiting for a request…</p>
								<button class="plain" disabled={busy} onclick={(event) => ask('regenerate', event.currentTarget)}>Replace invitation</button>
							{:else}
								<h2>Waiting for approval</h2>
								<p>The sender will review your verified address. Leave this tab open until they respond.</p>
							{/if}
						</section>
						{#if pendingAction}
							<div class="confirm-action" role="group" aria-label="Confirm action">
								<p>{pendingAction === 'replace' ? 'Remove the recipient and end this connection?' : pendingAction === 'regenerate' ? 'Cancel the old invitation and create a new one?' : sender ? 'Close this share and invalidate its invitation?' : 'Leave this share and disconnect?'}</p>
								<div class="actions">
									<button class="button primary" onclick={() => { const action = pendingAction; if (action) void perform(() => enact(action)); }}>{pendingAction === 'replace' ? 'Remove recipient' : pendingAction === 'regenerate' ? 'Replace invitation' : sender ? 'Close share' : 'Leave share'}</button>
									<button class="button secondary" {@attach focusSafe} onclick={dismiss}>Go back</button>
								</div>
							</div>
						{:else}
							<div class="session-actions">
								{#if sender && connection.peer && !verified}<button class="plain" disabled={busy} onclick={(event) => ask('replace', event.currentTarget)}>Remove recipient</button>{/if}
								<button class="plain" disabled={busy} onclick={(event) => ask('close', event.currentTarget)}>{sender ? 'Close share' : 'Leave share'}</button>
							</div>
						{/if}
					{/if}
				</div>
				<aside aria-label="Transfer steps">
					<p class="eyebrow">{finished || ended ? "Session" : "Current step"}</p>
					{#if !finished && !ended && progress < 4}
						<h3 aria-current="step">{[mode === 'receive' ? 'Check invitation' : 'Invite', 'Connect', 'Compare codes', 'Transfer'][progress]}</h3>
					{/if}
					{#if !finished && !ended}<p class="work-note">Keep both tabs open until the transfer finishes.</p>{/if}
					<p class="work-note-links"><a target="_blank" aria-describedby="new-tab" rel="noreferrer" href={siteBase + '/help#large-files'}>Large file guide ↗</a><a target="_blank" aria-describedby="new-tab" rel="noreferrer" href={siteBase + '/help#restart'}>Restart and recovery ↗</a></p>
				</aside>
			</div>
		{/if}
	{/if}
</main>
