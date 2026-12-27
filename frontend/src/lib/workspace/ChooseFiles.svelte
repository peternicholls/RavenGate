<script lang="ts">
	import { bytes } from './display';

	let { files = $bindable([]), folders }: { files: File[]; folders: boolean } = $props();
	let picker: HTMLInputElement;
	let choose: HTMLButtonElement;
	let list = $state<HTMLUListElement>();

	function remove(index: number) {
		if (!list) return;
		const buttons = list.querySelectorAll('button');
		// Move focus before the row disappears so it stays in the picker.
		(buttons[index + 1] ?? buttons[index - 1] ?? choose).focus();
		files = files.filter((_, i) => i !== index);
		warning = '';
	}
	let folder = $state<HTMLInputElement>();
	let dragging = $state(false);
	let warning = $state('');
	let total = $derived(files.reduce((sum, f) => sum + f.size, 0));

	function collect(items: FileList | null) {
		warning = '';
		if (!items?.length) return;
		const unique = new Map(files.map((file) => [file.webkitRelativePath || file.name, file]));
		for (const file of Array.from(items)) {
			const key = file.webkitRelativePath || file.name;
			if (unique.has(key)) {
				warning = 'A file with the same path was already selected. Remove it first to choose a different copy.';
				continue;
			}
			unique.set(key, file);
		}
		files = Array.from(unique.values());
	}

	function drop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		if (!event.dataTransfer) return;
		if (Array.from(event.dataTransfer.items).some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
			warning = folders ? 'Use Choose folder to keep the full folder structure.' : 'Choose individual files in this browser.';
			return;
		}
		collect(event.dataTransfer.files);
	}
</script>
<div class="selection">
	<input hidden type="file" aria-label="Select files" multiple bind:this={picker} onchange={() => { collect(picker.files); picker.value = ''; }} />
	{#if folders}
		<input hidden type="file" aria-label="Select folder" webkitdirectory multiple bind:this={folder} onchange={() => { collect(folder?.files ?? null); if (folder) folder.value = ''; }} />
	{/if}
	<div class={['dropzone', { dragging, filled: files.length > 0 }]} role="group" aria-label="Add files"
		ondragover={(event) => { event.preventDefault(); dragging = true; }}
		ondragleave={() => { dragging = false; }} ondrop={drop}>
		{#if files.length === 0}
			<svg viewBox="0 0 64 52" width="60" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
				<path d="M12 9H5v37h45v-6M12 9h11l5 5h21v5M14 43l5-22h40l-5 22H14Z" />
				<path d="M35 32V4m-9 9 9-9 9 9" stroke-width="2.5" stroke="var(--accent)" />
			</svg>
			<h3>Drop files here</h3>
			<p>Files stay on your device until you choose to send.</p>
		{/if}
		<div class="actions">
			<button type="button" class="button secondary" bind:this={choose} onclick={() => picker.click()}>{files.length ? 'Add files' : 'Choose files'}</button>
			{#if folders}<button type="button" class="folder" onclick={() => folder?.click()}>Choose folder</button>{/if}
		</div>
	</div>
	{#if warning}<p class="notice" role="alert">{warning}</p>{/if}
	{#if files.length}
		<div class="summary"><b>{files.length} {files.length === 1 ? 'file' : 'files'} · {bytes(total)}</b>
			<button class="folder" onclick={() => { choose.focus(); files = []; warning = ''; }}>Clear all</button>
		</div>
		<ul bind:this={list}>
			{#each files as file, i (file)}
				<li><span dir="auto">{file.webkitRelativePath || file.name}</span><small>{bytes(file.size)}</small>
					<button aria-label={'Remove ' + (file.webkitRelativePath || file.name)} onclick={() => remove(i)}>×</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.dropzone { display: grid; place-items: center; padding: clamp(1.25rem,3vw,2rem) 1.15rem; text-align: center; border: 1.5px dashed #8395a7; border-radius: 8px; background: var(--surface); }
	.dropzone.dragging { border-color: var(--accent); background: #fae6d4; }
	.filled { padding: .6rem; }
	h3 { font: 600 1.5rem var(--display); margin: .7rem 0 .25rem; letter-spacing: -.035em; }
	p { font-size: .92rem; color: var(--muted); }
	.actions,.summary { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: .85rem; }
	.summary { justify-content: space-between; margin: 1rem 0 .5rem; font-size: .95rem; }
	.folder { padding: .4rem; border: none; background: none; color: var(--accent-dark); text-decoration: underline; text-underline-offset: .25em; }
	ul { margin: 0; list-style: none; padding: 0; max-height: 14rem; overflow-y: auto; }
	li { display: flex; align-items: center; gap: .75rem; padding: .25rem 0; border-top: 1px solid var(--line); }
	li span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	li small { color: var(--muted); }
	li button { border: none; font-size: 1.45rem; color: var(--ink); background: none; width: 2.75rem; height: 2.75rem; }
</style>
