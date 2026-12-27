<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import TransferBenefits from '#lib/site/TransferBenefits.svelte';
	import LargeFiles from '#lib/site/LargeFiles.svelte';
	import DirectTransfer from '#lib/site/DirectTransfer.svelte';
</script>

<svelte:head>
	<title>RavenGate — Private, peer-to-peer transfer for large files</title>
	<meta name="description" content="Transfer large files and projects directly to the person you approve. Encrypted in transit, with no cloud upload. Send video rushes, audio, ZIP files and disc images." />
</svelte:head>

<main>
	<section class="hero" aria-labelledby="hero-title">
		<div class="page-shell hero-inner">
			<div class="hero-copy">
				<p class="eyebrow">Large file transfer</p>
				<h1 id="hero-title">Send files <em>direct.</em></h1>
				<p class="lead">Just your browser. <strong>Private. Secure. <a href="#benefits-title">No cloud.</a></strong></p>
				<div class="actions">
					<a href={siteBase + '/app'} class="button primary">Send files <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h14m-6-6 6 6-6 6" /></svg></a>
					<a href={siteBase + '/join'} class="button secondary">Receive files</a>
				</div>
				<p class="invited">Private beta · Both people need a beta invitation.</p>
			</div>
			<div class="art"><DirectTransfer /></div>
		</div>
	</section>
	<div class="assurances">
		<ul class="page-shell">
			<li><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 7 0 0 1 12-5m0 3 3 3 5-6"/></svg> You approve the recipient</li>
			<li><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 1 1 10 0v3m-5 5v2"/></svg> Encrypted in transit</li>
			<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 5v7c0 4 4 8 9 10 5-2 9-6 9-10V5zM8 12l3 3 5-6"/></svg> Every file checked on arrival</li>
		</ul>
	</div>
	<LargeFiles />
	<TransferBenefits />
	<section class="story page-shell" aria-labelledby="story-title">
		<img src={siteBase + '/mark.svg'} alt="" width="501" height="289" />
		<div>
			<h2 id="story-title">Why Raven Gate?</h2>
			<p>In <cite>Game of Thrones</cite>, when news has to cross a kingdom, you send a raven. We took our name from that trusted messenger.</p>
			<p><strong>The gate is yours to open.</strong> Imagine you send your editor a link to an unreleased film. Your editor can forward the link, but your permission doesn’t go with it. You check the recipient’s verified email address and decide who to approve.</p>
			<p>Say you sent the link by email. You can call your editor to compare the short code on your screens. Only when you both confirm it matches can your editor see the filenames and accept the transfer.</p>
		</div>
	</section>
</main>

<style>
	.story { display: grid; grid-template-columns: 1fr 2fr; align-items: center; gap: clamp(2rem, 6vw, 6rem); padding-top: clamp(3rem, 7vw, 7rem); }
	.story img { width: min(85%, 18rem); height: auto; justify-self: center; }
	.story h2 { margin-bottom: 1.25rem; }
	.story p { max-width: 62ch; color: var(--muted); font-size: clamp(1.05rem, 1.45vw, 1.25rem); line-height: 1.6; margin: 1em 0 0; }
	.story strong { color: var(--ink); }
	@media (max-width: 780px) {
		.story { grid-template-columns: 1fr; gap: 1.25rem; }
		.story img { width: 6rem; justify-self: start; }
	}
	.hero { background: linear-gradient(113deg, #fafcfd 0%, #f2f7fb 100%); }
	.hero-inner { min-height: clamp(480px, 42vw, 680px); display: grid; grid-template-columns: 1fr 1.04fr; gap: clamp(1.5rem, 3vw, 3.25rem); align-items: center; padding-block: clamp(3.5rem, 6vw, 6.2rem); }
	.eyebrow { color: var(--accent-dark); margin-bottom: 1.25rem; }
	h1 { text-wrap: balance; margin-bottom: 1.55rem; font-size: clamp(2.15rem,4.36vw,4.25rem); line-height: 1.08; letter-spacing: -.052em; font-weight: 690; }
	h1 em { color: var(--accent-dark); font-style: normal; }
	.lead { font-size: clamp(1.1rem,1.52vw,1.4rem); line-height: 1.5; margin-bottom: 1.9rem; color: var(--muted); letter-spacing: -.018em; }
	.lead a { color: inherit; text-decoration: underline dotted; text-underline-offset: .2em; }
	.lead strong { font-weight: 620; color: var(--ink); }
	.actions { display: flex; flex-wrap: wrap; gap: .85rem; }
	.actions .button { min-height: 54px; padding: .9rem 1.55rem; font-size: 1.05rem; }
	.actions svg,.assurances svg { stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; fill: none; width: 1.25rem; }
	.invited { margin: 1rem 0 0; font-size: .94rem; color: var(--muted); }
	.art { width: 100%; min-width: 0; }
	.assurances { border-block: 1px solid var(--line); background: var(--surface); }
	.assurances ul { display: flex; align-items: center; justify-content: space-between; gap: .85rem 1.8rem; padding: 1.8rem 0; margin-block: 0; list-style: none; }
	.assurances li { display: flex; align-items: center; gap: .8rem; font-size: clamp(.96rem,1.32vw,1.15rem); font-weight: 620; }
	.assurances svg { color: var(--accent-dark); stroke-width: 1.7; flex: none; width: 26px; }
	@media(max-width: 940px) {
		.hero-inner { grid-template-columns: 1fr 1fr; }
		.actions .button { padding: .85rem 1.1rem; min-height: 48px; }
		.assurances ul { gap: 1rem; }
	}
	@media(max-width: 780px) {
		.hero-inner { grid-template-columns: minmax(0,1fr); padding-block: 2.9rem 1.6rem; gap: 2rem; }
		.hero-copy { text-align: center; }
		h1 { font-size: clamp(1.8rem,8.8vw,3.8rem); margin-bottom: 1.15rem; }
		.lead { margin-bottom: 1.5rem; font-size: clamp(1rem,4.3vw,1.2rem); }
		.eyebrow { margin-bottom: 1rem; }
		.actions { justify-content: center; gap: .65rem; }
		.actions .button { padding: .75rem 1.05rem; font-size: .98rem; }
		.art { max-width: 530px; margin-inline: auto; }
		.invited { font-size: .86rem; }
		.assurances ul { gap: .9rem; flex-direction: column; align-items: flex-start; width: fit-content; padding-block: 1.5rem; }
		.assurances li { font-size: 1rem; }
		.assurances svg { width: 22px; }
	}
</style>
