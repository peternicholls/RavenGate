<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import { onDestroy, onMount } from 'svelte';
	import { hashBlob } from '#lib/transfer/hash.ts';
	import { sampleDigest } from '#lib/site/sample.ts';
	import { bytes } from '#lib/workspace/display.ts';
	import PageIntro from '#lib/site/PageIntro.svelte';

	let choose: HTMLButtonElement;
	let picker: HTMLInputElement;
	let work: AbortController | null = null;
	let name = $state('');
	let size = $state(0);
	let read = $state(0);
	let digest = $state('');
	let expected = $state('');
	let error = $state('');
	let busy = $state(false);
	let copied = $state(false);
	let reference = $derived(expected.trim().toLowerCase());
	let valid = $derived(/^[0-9a-f]{64}$/.test(reference));
	onMount(() => {
		if (new URLSearchParams(location.search).get('sample') === '1') expected = sampleDigest;
	});

	function reset() {
		work?.abort();
		work = null;
		name = digest = error = '';
		read = size = 0;
		copied = busy = false;
		picker.value = '';
	}
	async function check() {
		const file = picker.files?.[0];
		if (!file) return;
		reset();
		name = file.name;
		size = file.size;
		const task = new AbortController();
		work = task;
		busy = true;
		try {
			const result = await hashBlob(file, task.signal, (count) => { if (work === task) read = count; });
			if (work === task) digest = result;
		} catch {
			if (!task.signal.aborted) error = 'The file could not be read. Check its location and permissions, then choose it again.';
		} finally {
			if (work === task) { busy = false; work = null; }
		}
	}
	async function copy() {
		try { await navigator.clipboard.writeText(digest); copied = true; }
		catch { error = 'Select the fingerprint and use your browser’s Copy command.'; }
	}
	onDestroy(() => work?.abort());
</script>

<svelte:head>
	<title>Verify a file locally — RavenGate</title>
	<meta name="description" content="Compare a received file with its original using SHA-256 in your browser. The file stays on your device." />
</svelte:head>

<main class="page-shell check">
	<PageIntro label="File integrity" title="Does your copy match?" description="Choose a file to calculate its SHA-256 fingerprint. The file stays on this device. You don’t need an account." />
	<div class="layout">
		<section aria-label="Local file check">
			<input type="file" hidden bind:this={picker} aria-label="File to verify" onchange={check} />
			{#if name}<p class="chosen"><bdi>{name}</bdi> · {bytes(size)}</p>{/if}
			<div role="status" aria-atomic="true">
				{#if valid && digest}
					{#if reference === digest}
						<p class="match">Files match.</p>
					{:else}
						<p class="notice"><strong>Files differ.</strong> Check the original before using this copy.</p>
					{/if}
				{/if}
			</div>
			{#if busy}
				<progress max={Math.max(1, size)} value={read} aria-label="File check progress"></progress>
				<p role="status">Checking {bytes(read)} of {bytes(size)}…</p>
			{/if}
			{#if error}<p role="alert" class="notice">{error}</p>{/if}
			{#if digest}
				<h2>SHA-256 fingerprint</h2>
				<output aria-label="Calculated fingerprint" aria-live="off">{digest}</output>
				<p class="next-check">Choose another file to check.</p>
			{/if}
			<div class="actions">
				<button class="button primary" bind:this={choose} disabled={busy} onclick={() => picker.click()}>{name ? 'Choose another file' : 'Choose file'}</button>
				{#if name}<button class="button secondary" onclick={() => { reset(); expected = ''; queueMicrotask(() => choose.focus()); }}>{busy ? 'Cancel' : 'Clear'}</button>{/if}
				{#if digest}<button class="button secondary" onclick={copy}>{copied ? 'Copied' : 'Copy fingerprint'}</button>{/if}
			</div>
			<label class="field">Compare with the original fingerprint (optional)
				<input type="text" maxlength="80" spellcheck="false" autocomplete="off" bind:value={expected} placeholder="Paste the 64-character SHA-256 value" />
			</label>
			{#if reference === sampleDigest}<p>Using the fingerprint of the <a href={siteBase + '/help#sample'}>RavenGate test file</a>.</p>{/if}
			<div aria-live="polite">
				{#if reference && !valid}
					<p class="notice">Enter 64 characters using 0–9 and A–F.</p>
				{:else if valid && !name}
					<p>Ready to compare. Choose the received file.</p>
				{/if}
			</div>
		</section>
		<aside>
			<h2>Check both ends</h2>
			<p>The sender calculates the original’s fingerprint and shares just that value through a trusted channel. The recipient selects the saved copy and pastes the original value here.</p>
			<p>If the fingerprints match, your copy has the same contents as the original. This doesn’t tell you whether the file is safe to open or how it reached you.</p>
			<a href={siteBase + '/technical#inspect'}>Check with an independent tool →</a>
		</aside>
	</div>
</main>
<style>
	.check { max-width: 1120px; }
	.check :global(.intro) { padding-bottom: clamp(1rem, 2vw, 1.5rem); }
	.layout { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, .9fr); gap: clamp(2rem,7vw,6rem); }
	h2 { font-size: 1.65rem; margin-bottom: .85rem; }
	p { color: var(--muted); overflow-wrap: anywhere; }
	.actions { display: flex; gap: .6rem; flex-wrap: wrap; }
	.chosen { margin: 0 0 1rem; }
	output { display: block; padding: .9rem; border: 1px solid var(--line); background: var(--surface); font: .95rem/1.55 ui-monospace, monospace; overflow-wrap: anywhere; user-select: all; }
	.next-check { margin: 1.5rem 0 .65rem; }
	.field { margin-block: 1.7rem 1rem; }
	.field input { min-width: 0; }
	.match { font-weight: 650; color: #186344; }
	progress { accent-color: var(--accent); width: 100%; }
	@media(max-width: 700px) { .layout { grid-template-columns: minmax(0, 1fr); } }
</style>
