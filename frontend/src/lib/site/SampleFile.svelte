<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import { sampleFile, sampleName, sampleDigest } from './sample';
	let prepared = $state(false);
	let failed = $state(false);

	function download() {
		prepared = failed = false;
		try {
			const link = document.createElement('a');
			const url = URL.createObjectURL(sampleFile());
			link.href = url;
			link.download = sampleName;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 30_000);
			prepared = true;
		} catch {
			failed = true;
		}
	}
</script>

<div>
	<p>Your browser can create a 33.6 MB file so you can practise without sharing personal files. Save it on the sending device, then follow the steps below.</p>
	<div class="sample-actions">
		<button class="button secondary" onclick={download}>Create and save test file</button>
		<a href={siteBase + '/verify?sample=1'}>Check the received copy →</a>
	</div>
	{#if prepared}<p role="status">Look for <bdi>{sampleName}</bdi> in your downloads. You don’t need to open it.</p>{/if}
	{#if failed}<p role="alert" class="notice">This browser couldn’t create the sample. Try a desktop browser or use a small file you can share.</p>{/if}
	<details>
		<summary>Expected SHA-256 fingerprint</summary>
		<code>{sampleDigest}</code>
	</details>
</div>

<style>
	.sample-actions { display: flex; flex-wrap: wrap; gap: .8rem 1.2rem; align-items: center; margin-bottom: 1rem; }
	details { font-size: .95rem; }
	summary { cursor: pointer; width: fit-content; color: var(--ink); font-weight: 600; }
	code { display: block; margin-top: .5rem; user-select: all; overflow-wrap: anywhere; }
</style>
