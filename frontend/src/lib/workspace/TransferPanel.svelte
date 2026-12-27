<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import { onMount } from 'svelte';
	import { DurableOutput, type TransferController, type TransferSnapshot, type RateLimit } from '../transfer';
	import { MEMORY_LIMIT, memoryAdvice } from '../transfer/output';
	import { readTransfer, recoveryKey } from '../transfer/checkpoint';
	import { bytes } from './display';
	import ChooseFiles from './ChooseFiles.svelte';

	interface Battery extends EventTarget { charging: boolean }
	let { engine, state: transferState, sender, files = $bindable([]), folders, directory, peer, onreset, oncancel }:
		{ engine: TransferController; state: TransferSnapshot; sender: boolean; files: File[]; folders: boolean; directory: boolean;
		  peer: string | null; onreset: (receive?: boolean) => void; oncancel: (button: HTMLElement) => void } = $props();
	let issue = $state('');
	let choosing = $state(false);
	let cap = $state(4);
	let onBattery = $state<boolean | null>(null);
	let autoPause = $state(false);
	let autoPaused = $state(false);
	let quota = $state<number | null>(null);
	let checking = $state(true);
	let discarding = $state(false);
	let folderUnavailable = $state(false);
	$effect(() => {
		const binding = engine.recoveryBinding;
		if (sender || !recover || !directory || !binding) return;
		let active = true;
		folderUnavailable = false;
		void recoveryKey(binding, 'receiver').then(readTransfer).then(record => {
			if (active && !record?.directory) folderUnavailable = true;
		}).catch(() => { if (active) folderUnavailable = true; });
		return () => { active = false; };
	});
	let requested = $state<string[]>([]);
	const limits: RateLimit[] = [10, 25, 50, 100, null];
	let rateLabel = $derived(limits[cap] ? limits[cap] + ' Mbps' : 'Unlimited');
	const status = {
		ready: 'Connection verified', hashing: 'Checking your files',
		awaiting_acceptance: 'Waiting for acceptance', transferring: 'Transferring files',
		verifying: 'Verifying files', paused: 'Transfer paused', complete: 'Transfer complete', awaiting_completion: 'Files verified. Confirming closure…',
		recovery_ready: 'Resume this transfer', reconnecting: 'Reconnecting', cancelled: 'Transfer cancelled', failed: 'Transfer stopped'
	};
	let complete = $derived(transferState.phase === 'complete');
	let terminal = $derived(complete || transferState.phase === 'failed' || transferState.phase === 'cancelled');
	let review = $derived(!sender && transferState.phase === 'awaiting_acceptance');
	let recipientChecking = $derived(sender && transferState.phase === 'transferring' &&
		transferState.files.some((file) => file.status === 'verifying'));
	const checkLabels = {
		received: 'Checking received data',
		partial: 'Checking temporary file',
		saving: 'Saving to your folder',
		saved: 'Checking saved copy'
	};
	let total = $derived(transferState.files.reduce((sum, f) => sum + f.size, 0));
	let transferred = $derived(transferState.files.reduce((sum, f) => sum + f.bytes, 0));
	let recover = $derived(transferState.phase === 'recovery_ready');
	let oversized = $derived(total > MEMORY_LIMIT);
	let memoryNotice = $derived(memoryAdvice(total, directory));
	let remaining = $derived(transferState.files.filter((file) => file.available && !requested.includes(file.id)).length);

	function eta(seconds: number) {
		const minutes = Math.ceil(seconds / 60);
		if (seconds < 60) return Math.max(1, Math.ceil(seconds)) + ' s';
		if (minutes < 60) return minutes + ' min';
		return Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min';
	}

	onMount(() => {
		let battery: Battery | undefined;
		let active = true;
		const power = () => { if (battery) onBattery = !battery.charging; };
		if (sender) {
			const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
			void nav.getBattery?.().then((value) => {
				if (!active) return;
				battery = value;
				battery.addEventListener('chargingchange', power);
				power();
			}).catch(() => {});
		}
		return () => { active = false; battery?.removeEventListener('chargingchange', power); };
	});

	$effect(() => {
		if (!review) return;
		// Hashing large sources can take minutes. Get a fresh estimate when
		// the actual batch is offered, before enabling either accept button.
		checking = true;
		quota = null;
		let active = true;
		const timer = setTimeout(() => { if (active) checking = false; }, 3000);
		void (async () => {
			try {
				const estimate = await navigator.storage?.estimate?.();
				if (active && estimate?.quota !== undefined && estimate.usage !== undefined)
					quota = Math.max(0, estimate.quota - estimate.usage);
			} catch { /* A missing estimate does not imply sufficient disk space. */ }
			finally { clearTimeout(timer); if (active) checking = false; }
		})();
		return () => { active = false; clearTimeout(timer); };
	});

	$effect(() => {
		if (autoPause && onBattery && transferState.phase === 'transferring') {
			autoPaused = true;
			engine.pause();
		}
		if (autoPaused && !onBattery && transferState.phase === 'paused') {
			autoPaused = false;
			engine.resume();
		}
	});

	function resume() {
		if (onBattery) autoPause = false;
		autoPaused = false;
		engine.resume();
	}

	async function act(action: () => Promise<void>) {
		issue = '';
		choosing = true;
		try { await action(); }
		catch (error) {
			issue = error instanceof DOMException && error.name === 'QuotaExceededError'
				? 'There isn’t enough space to save these files. Free up space or choose a different drive.'
				: error instanceof Error ? error.message : 'Unable to continue this transfer.';
		}
		finally { choosing = false; }
	}

	async function chooseDestination(restart = false) {
		const manifest = transferState.manifest;
		const binding = engine.recoveryBinding;
		const picker = (window as Window & {
			showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
		}).showDirectoryPicker;
		if (!manifest || !picker || !binding) throw new Error('Local folder access requires a verified connection in a supported browser.');
		let destination: FileSystemDirectoryHandle;
		try {
			destination = await picker.call(window, { mode: 'readwrite' });
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') return;
			throw new Error('Folder access was denied. Choose a writable local folder or use individual downloads for a small batch.');
		}
		const output = restart
			? await DurableOutput.restart(destination, manifest, binding)
			: await DurableOutput.create(destination, manifest, binding);
		try {
			if (restart) await engine.recover(undefined, output);
			else await engine.accept(output);
		} catch (error) {
			await output.release().catch(() => {});
			throw error;
		}
	}

	async function reselect() {
		const ordered = transferState.files.map((entry) => files.find((f) => (f.webkitRelativePath || f.name) === entry.name));
		if (files.length !== ordered.length || !ordered.every((file): file is File => file !== undefined))
			throw new Error('Choose the same files and folders as the original transfer.');
		await engine.recover(ordered);
	}

	function focusButton(node: HTMLElement) {
		queueMicrotask(() => node.focus());
	}

	function download(id: string) {
		try {
			engine.downloadFile(id);
			if (!requested.includes(id)) requested = [...requested, id];
		} catch { issue = 'Your browser could not start this download.'; }
	}
</script>

<section class="transfer" aria-label="File transfer">
	<p class="eyebrow">{sender ? 'Sending to' : 'Receiving from'} <bdi>{peer || 'verified participant'}</bdi></p>
	<h2 aria-live="polite" aria-atomic="true">{review ? 'Review files' : recipientChecking ? 'Recipient checking files' : status[transferState.phase]}</h2>
	{#if issue || transferState.error}<p role="alert" class="notice">{transferState.error || issue}</p>{/if}
	{#if transferState.warning}<p class="notice">{transferState.warning}</p>{/if}
	{#if transferState.phase === 'ready'}
		{#if sender}
			<ChooseFiles bind:files {folders} />
		{:else}
			<p>Waiting for the sender to choose files. You’ll see the list before you accept.</p>
		{/if}
	{:else if transferState.phase === 'hashing'}
		<p>Preparing each file on your device so the recipient can check it arrived intact.</p>
	{:else if recipientChecking || transferState.phase === 'verifying'}
		<p>Keep both tabs open. Checking a large file can take several minutes.</p>
	{:else if recover}
		{#if sender}
			<p>Reselect the original files or folder. RavenGate checks each one before sending any missing pieces.</p>
			<ChooseFiles bind:files {folders} />
		{:else if directory}
			<p>{folderUnavailable ? 'The previous folder is unavailable. Restart in a new folder.' : 'Allow access to the previous folder to check the saved files.'} Choosing a new folder restarts the transfer and leaves the previous folder alone.</p>
		{:else}
			<p>Your browser has no saved folder. Ask the sender for a new invitation to restart the transfer.</p>
		{/if}
	{:else if transferState.phase === 'reconnecting'}
		<p>Waiting for both devices to check their saved progress. Keep this page open. <a target="_blank" aria-describedby="new-tab" rel="noreferrer" href={siteBase + '/help#restart'}>Recovery help</a></p>
	{:else if review}
		<p>Accept files only from someone you trust. Check the names and sizes before continuing.</p>
		{#if transferState.files.some(file => /\.(iso|dmg|img)$/i.test(file.name))}
			<p>Check that the drive has enough space. Wait for the file check before mounting a disc image.</p>
		{/if}
		{#if directory}
			<p>Allow up to {bytes(total * 2)} of free space for the files and a temporary copy. Choose a folder for recovery. Individual downloads lose progress on refresh.</p>
		{:else}
			<p>Individual downloads use memory. Keep this tab open and save the files after verification.</p>
		{/if}
		{#if memoryNotice}<p class="notice">{memoryNotice}</p>{/if}
		{#if quota !== null && quota < total * 1.1}<p class="notice">The browser storage quota has {bytes(quota)} remaining, below the recommended {bytes(Math.ceil(total * 1.1))}. Check free space on the destination drive separately.</p>{/if}
	{:else if complete}
		<p>{sender ? 'The recipient confirmed that every file matched the original.' : 'Every file matches the original.'}
			{#if remaining} Download your files before you close this page.{:else if requested.length} Download requested. Check your browser’s downloads before leaving.{/if}
		</p>
	{:else if transferState.phase === 'paused' && autoPaused}
		<p>Your device is on battery power. Plug it in or resume manually.</p>
	{/if}
	{#if transferState.outputFolder}
		<p>{complete ? 'Saved in' : 'Saving in'} <strong>{transferState.outputFolder}</strong> inside your chosen folder.</p>
	{/if}
	{#if !terminal && transferState.persistent === false && !sender}
		<p>Recovery is limited to this session. Keep this tab open.</p>
	{/if}
	{#if transferState.files.length}
		<div class="totals">
			<strong>{transferState.files.length} {transferState.files.length === 1 ? 'file' : 'files'} · {bytes(total)}</strong>
			{#if transferState.phase === 'transferring' || transferState.phase === 'paused'}
				<span>{bytes(transferred)} transferred</span>
			{/if}
		</div>
		<ul class="files">
			{#each transferState.files as file (file.id)}
				<li>
					<div class="info"><strong dir="auto">{file.name}</strong><small>{bytes(file.size)}</small></div>
					{#if file.status === 'verified'}
						<div class="file-state">
							<span class="verified">✓ Verified</span>
							{#if file.available && (complete || transferState.phase === 'awaiting_completion')}
								<button class={transferState.files.length === 1 ? "button primary" : "plain"} aria-label={'Download ' + file.name} onclick={() => download(file.id)}>{requested.includes(file.id) ? 'Download again' : 'Download'}</button>
							{/if}
						</div>
					{:else if file.status === 'verifying'}
						{#if file.check && file.size}
							<small>{checkLabels[file.check.stage]} · {bytes(file.check.bytes)} of {bytes(file.size)}</small>
							<progress aria-label={checkLabels[file.check.stage] + ' for ' + file.name} value={file.check.bytes} max={file.size}></progress>
						{:else}
							<small>{sender ? 'Waiting for the recipient’s check…' : 'Checking integrity…'}</small>
						{/if}
					{:else if transferState.phase === 'hashing' || file.status === 'transferring'}
						<progress aria-label={'Progress for ' + file.name} value={file.bytes} max={Math.max(1,file.size)}></progress>
					{/if}
				</li>
			{/each}
		</ul>
		{#if transferState.phase === 'transferring' && !recipientChecking && transferred < total}
			{#if transferState.rateMbps && transferState.etaSeconds !== null}
				<p class="rate">{transferState.rateMbps.toFixed(1)} Mbps · about {eta(transferState.etaSeconds)} left</p>
			{:else}
				<p class="rate">Estimating time remaining…</p>
			{/if}
		{/if}
	{/if}
	{#if sender && !terminal}
		<details><summary>Transfer settings</summary>
		<div class="tools">
			<div class="slider">
				<label for="send-rate">Upload limit <strong>{rateLabel}</strong></label>
				<input id="send-rate" type="range" min="0" max="4" step="1" aria-label="Upload limit" aria-valuetext={rateLabel}
					bind:value={cap} oninput={(event) => engine.setRateLimit(limits[event.currentTarget.valueAsNumber])} />
				<div aria-hidden="true"><span>10</span><span>25</span><span>50</span><span>100</span><span>Max</span></div>
			</div>
			{#if onBattery !== null}<label><input type="checkbox" bind:checked={autoPause} /> Pause on battery</label>{/if}
		</div></details>
	{/if}
	<div class="actions">
		{#if sender && transferState.phase === 'ready'}
			<button class="button primary" disabled={!files.length || choosing} onclick={() => act(() => engine.send(files))}>Send files</button>
		{:else if recover}
			{#if sender}
				<button class="button primary" disabled={choosing || !files.length} onclick={() => act(reselect)}>{choosing ? 'Checking originals…' : 'Resume transfer'}</button>
			{:else if directory}
				<button class={folderUnavailable ? "button secondary" : "button primary"} disabled={choosing} onclick={() => act(async () => {
					try { await engine.recover(); }
					catch (error) { folderUnavailable = true; throw error; }
				})}>{choosing ? 'Checking folder…' : 'Resume in previous folder'}</button>
				<button class={folderUnavailable ? "button primary" : "button secondary"} disabled={choosing} onclick={() => act(() => chooseDestination(true))}>Restart in new folder</button>
			{:else}
				<button class="button primary" onclick={() => onreset(true)}>Paste a new invitation</button>
			{/if}
		{:else if review}
			{#if directory}<button class="button primary" disabled={checking || choosing} onclick={() => act(() => chooseDestination())}>Accept to folder</button>{/if}
			{#if !oversized}<button class={['button', directory ? 'secondary' : 'primary']} disabled={checking || choosing} onclick={() => act(() => engine.accept())}>Accept files</button>{/if}
			<button class="button secondary" disabled={choosing} onclick={() => act(() => engine.reject())}>Decline files</button>
		{:else if transferState.phase === 'awaiting_completion'}
			<button class="button secondary" disabled={choosing || transferState.confirming} onclick={() => act(() => engine.retryCompletion())}>Retry confirmation</button>
		{:else if sender && transferState.phase === 'transferring'}
			<button class="button secondary" onclick={() => engine.pause()}>Pause</button>
		{:else if sender && transferState.phase === 'paused'}
			<button class="button primary" onclick={resume}>Resume</button>
		{/if}
		{#if (complete || transferState.phase === 'awaiting_completion') && !sender && transferState.files.length > 1 && transferState.files.every((file) => file.available)}
			<button class="button primary" disabled={choosing} onclick={() => act(async () => {
				await engine.downloadBatch();
				requested = transferState.files.map((file) => file.id);
			})}>{choosing ? 'Preparing ZIP…' : 'Download all as ZIP'}</button>
		{/if}
		{#if discarding}
			<div role="group" aria-label="Discard files">
				<p>Some files have no download request. Starting over removes these copies from this tab.</p>
				<button class="button secondary" {@attach focusButton} onclick={() => discarding = false}>Return to downloads</button>
				<button class="plain" onclick={() => onreset()}>Discard and start over</button>
			</div>
		{:else if terminal}
			<button class="button secondary" onclick={() => { if (complete && remaining) discarding = true; else onreset(); }}>{complete ? 'New transfer' : 'Start again'}</button>
		{:else if transferState.phase !== 'ready'}
			<button class="plain" onclick={(event) => oncancel(event.currentTarget)}>Cancel transfer</button>
		{/if}
	</div>
	{#if transferState.phase !== 'ready'}<button class="plain" onclick={() => engine.downloadLog()}>Download transfer log</button><small> Includes timings, byte counts and recovery attempts.</small>{/if}
</section>

<style>
	summary { cursor: pointer; padding-block: .8rem; color: var(--accent-dark); }
	.transfer > .eyebrow { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem; }
	bdi { letter-spacing: normal; font-size: .95rem; text-transform: none; color: var(--ink); }
	.tools,.tools label,.info,.totals,.file-state { display: flex; gap: .6rem; align-items: center; flex-wrap: wrap; }
	.tools { gap: 1rem; margin: 1.2rem 0; font-size: .92rem; }
	.slider { width: min(100%, 19rem); }
	.slider label,.slider > div { display: flex; align-items: center; justify-content: space-between; }
	.slider > div { padding-inline: .1rem; color: var(--muted); font-size: .79rem; }
	.slider input { display: block; width: 100%; height: 1.6rem; margin: .25rem 0 0; cursor: pointer; }
	input { accent-color: var(--accent); width: 1rem; height: 1rem; }
	.files { list-style: none; padding: 0; max-height: min(25rem, 55vh); overflow-y: auto; }
	.files li { border-bottom: 1px solid var(--line); padding: .85rem 0; }
	.info,.file-state,.totals { justify-content: space-between; }
	.info strong { min-width: 0; overflow-wrap: anywhere; }
	.totals { padding: 1rem 0; border-block: 1px solid var(--line); }
	.file-state { margin-top: .5rem; }
	.file-state .plain { padding: .35rem 0; }
	.verified { font-weight: 550; color: #2f6042; }
	.rate, small, .file-state, .totals span { color: var(--muted); font-size: .9rem; font-variant-numeric: tabular-nums; }
	progress { width: 100%; margin-top: .6rem; accent-color: var(--deep); height: .75rem; }
</style>
