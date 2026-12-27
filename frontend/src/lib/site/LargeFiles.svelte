<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	const formats = [
		{ title: 'Video rushes', icon: 'M4 6h32v28H4Zm7 0v28M29 6v28M4 13h7m-7 7h7m-7 7h7m18-14h7m-7 7h7m-7 7h7M17 15l8 5-8 5z', detail: 'Send original camera files to your editor at full quality. Keep the card structure by choosing the whole folder.', example: 'MOV, MXF, MP4' },
		{ title: 'Audio', icon: 'M4 17v6m5-13v20m6-25v30m5-22v14m5-19v24m6-18v12m5-8v4', detail: 'Deliver uncompressed masters, multitrack recordings or individual stems to a producer. The files stay in their original format.', example: 'WAV, AIFF, FLAC' },
		{ title: 'Projects', icon: 'M3 31V8h12l4 5h15v6M3 32l4-14h31l-4 14z', detail: 'Collect your project and its linked media into one folder. Choose the folder in desktop Chrome or Edge, or zip it first to keep the structure together.', example: 'Project folders and linked assets' },
		{ title: 'ZIP files', icon: 'M7 3h17l9 9v25H7ZM24 3v10h9M15 3v4h4v4h-4v4h4v4h-4v4h4v4h-4zM14 27h6v5h-6z', detail: 'Keep a collection of files together in a single archive. Send the ZIP as it is. Your recipient can extract it after verification.', example: 'ZIP, 7Z, TAR' },
		{ title: 'Disc images', icon: 'M37 20a17 17 0 1 1-34 0 17 17 0 1 1 34 0ZM25 20a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM26 9a12 12 0 0 1 5 5M14 31a12 12 0 0 1-5-5M21 20h-2', detail: 'Send a disc image as one file. Choose a destination with enough free space and check the file before mounting it. Only open images from a trusted source.', example: 'ISO, DMG, IMG' }
	];
	let selected = $state(0);
</script>
<section class="formats page-shell" aria-labelledby="formats-title">
	<h2 id="formats-title">Built for large files and whole projects</h2>
	<div class="choices" role="group" aria-label="Choose a file type for advice">
		{#each formats as item, index}
			<button onclick={() => selected = index} aria-pressed={selected === index}>
				<svg aria-hidden="true" viewBox="0 0 40 40"><path d={item.icon}/></svg>
				{item.title}
			</button>
		{/each}
	</div>
	<div class="advice" aria-live="polite">
		<strong>{formats[selected].example}</strong>
		<p>{formats[selected].detail}</p>
		<a href={siteBase + '/help#large-files'}>Plan a large transfer →</a>
	</div>
</section>
<style>
	.formats { padding-block: clamp(3rem, 6vw, 5.5rem); }
	h2 { text-align: center; margin-bottom: 2.5rem; }
	.choices { display: flex; justify-content: center; flex-wrap: wrap; border-bottom: 1px solid var(--line); }
	button { flex: 1; min-width: 8rem; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: .8rem; padding: 1rem 1rem 1.5rem; color: var(--ink); font-size: clamp(1rem, 1.45vw, 1.25rem); font-weight: 630; background: transparent; border: none; border-bottom: 3px solid transparent; }
	button:hover, button[aria-pressed=true] { color: var(--accent-dark); }
	button[aria-pressed=true] { border-color: var(--accent); }
	svg { width: 46px; height: 46px; stroke: currentColor; stroke-width: 1.8; fill: none; stroke-linecap: round; stroke-linejoin: round; }
	.advice { display: grid; grid-template-columns: minmax(9rem, .7fr) 2fr auto; align-items: center; gap: 1.8rem; margin-top: 1.9rem; }
	.advice strong { font-size: 1.1rem; }
	.advice p { color: var(--muted); margin-bottom: 0; max-width: 64ch; font-size: 1.06rem; }
	.advice a { font-weight: 660; }
	@media(max-width: 750px) {
		h2 { margin-bottom: 1.5rem; }
		.choices { gap: .35rem; justify-content: center; }
		button { flex: 0 1 31%; min-width: 0; padding: .6rem .1rem; font-size: .92rem; gap: .4rem; }
		svg { width: 34px; height: 34px; }
		.advice { grid-template-columns: 1fr; gap: .6rem; }
	}
</style>
