<script lang="ts">
	
	import PageIntro from './PageIntro.svelte';
	import type { Snippet } from 'svelte';
	let { label, title, description, sections, children }: {
		label: string; title: string; description: string; sections: [string, string][]; children: Snippet
	} = $props();
</script>
<main class="page-shell guide">
	<PageIntro {label} {title} {description} />
	<div class="columns">
		<nav aria-label="On this page">
			<p class="eyebrow">On this page</p>
			{#each sections as section}
				<a href={'#' + section[0]}>{section[1]}</a>
			{/each}
			
		</nav>
		<article class="prose">{@render children()}</article>
	</div>
</main>
<style>
	.guide { max-width: 1170px; }
	.columns { display: grid; grid-template-columns: minmax(13rem, 1fr) minmax(0, 3fr); gap: clamp(1.75rem,6vw,6rem); }
	nav { display: grid; align-self: start; position: sticky; top: 1.7rem; gap: .2rem; padding: 1.25rem 0; border-top: 2px solid var(--accent); }
	nav a { padding-block: .45rem; font-weight: 590; text-decoration: none; color: var(--muted); }
	nav a:hover { color: var(--accent-dark); text-decoration: underline; }
	
	.eyebrow { margin-bottom: .6rem; }
	article { color: var(--muted); font-size: 1.09rem; overflow-wrap: anywhere; }
	article :global(h2) { color: var(--ink); border-top: 1px solid var(--line); padding-top: 1.4rem; scroll-margin-top: 1.5rem; font-size: clamp(1.5rem,2.5vw,2.1rem); margin-bottom: 1rem; }
	article :global(h2:first-child) { margin-top: 0; }
	article :global(h3) { font-size: 1.3rem; color: var(--ink); margin-bottom: .5rem; letter-spacing: -.02em; }
	article :global(strong) { color: var(--ink); font-weight: 670; }
	article :global(ol), article :global(ul) { padding-left: 1.4rem; }
	article :global(li) { padding-left: .3rem; }
	article :global(li::marker) { color: var(--accent-dark); font-weight: 650; }
	article :global(code) { font-size: .88em; }
	article :global(blockquote) { margin: 1rem 0; padding: 1.2rem; background: var(--surface); border-left: 3px solid var(--accent); line-height: 1.6; }
	@media(max-width: 730px) {
		.columns { grid-template-columns: minmax(0,1fr); }
		nav { position: static; display: flex; align-items: center; gap: .5rem 1.2rem; flex-wrap: wrap; padding: .75rem 0 0; }
		nav .eyebrow { display: none; }
		nav a { font-size: .95rem; color: var(--accent-dark); text-decoration: underline; }
		article { font-size: 1.03rem; }
	}
</style>
