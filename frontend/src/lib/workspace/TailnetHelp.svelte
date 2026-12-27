<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	const id = $props.id();
	let trigger: HTMLButtonElement;
	let panel: HTMLDivElement;
	let dismiss: HTMLButtonElement;
	let open = $state(false);

	function place() {
		if (!panel?.matches(':popover-open')) return;
		const box = trigger.getBoundingClientRect();
		const gap = 8, edge = 12;
		const centre = box.left + box.width / 2;
		const left = Math.max(edge, Math.min(centre - panel.offsetWidth / 2, innerWidth - panel.offsetWidth - edge));
		const above = innerHeight - box.bottom - gap < panel.offsetHeight + edge && box.top > innerHeight - box.bottom;
		const preferred = above ? box.top - gap - panel.offsetHeight : box.bottom + gap;
		const top = Math.max(edge, Math.min(preferred, innerHeight - edge - panel.offsetHeight));
		panel.style.left = left + 'px';
		panel.style.top = top + 'px';
		panel.style.setProperty('--pointer-x', Math.max(20, Math.min(panel.offsetWidth - 20, centre - left)) + 'px');
		panel.dataset.side = above ? 'above' : 'below';
	}

	function toggle() {
		open = panel.matches(':popover-open');
		if (open) {
			place();
			dismiss.focus({ preventScroll: true });
		} else if (document.activeElement === document.body || panel.contains(document.activeElement)) {
			// WebKit doesn't focus a mouse-activated button on every platform.
			trigger.focus({ preventScroll: true });
		}
	}

	function escape(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape') return;
		event.preventDefault();
		panel.hidePopover();
		trigger.focus({ preventScroll: true });
	}

	$effect(() => {
		if (!open) return;
		const observer = new ResizeObserver(place);
		observer.observe(panel);
		window.addEventListener('resize', place);
		window.addEventListener('scroll', place, true);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', place);
			window.removeEventListener('scroll', place, true);
		};
	});
</script>

<svelte:window onkeydown={escape} />

<button type="button" class="info" bind:this={trigger} aria-label="About Tailnet Mode"
	aria-haspopup="dialog" aria-expanded={open} aria-controls={id} popovertarget={id}>
	<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
		<circle cx="12" cy="12" r="9.5" stroke="currentColor" stroke-width="1.8"/>
		<circle cx="12" cy="7.65" r="1.25" fill="currentColor"/>
		<path d="M12 11v5.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
	</svg>
</button>
<div class="tailnet-info" bind:this={panel} {id} popover="auto" role="dialog"
	aria-labelledby={id + '-title'} aria-describedby={id + '-description'} ontoggle={toggle}>
	<div class="inside">
		<header>
			<h3 id={id + '-title'}>What is Tailnet Mode?</h3>
			<button type="button" class="close" aria-label="Close Tailnet information" bind:this={dismiss}
				popovertarget={id} popovertargetaction="hide">
				<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
			</button>
		</header>
		<div id={id + '-description'}>
			<p>Leave this off unless both devices use the same private Tailscale network, called a tailnet.</p>
			<p>It can help you connect on restricted networks. Your browser chooses the route, and Tailscale may relay encrypted traffic.</p>
		</div>
		<a href={siteBase + '/help#tailnet'} target="_blank" rel="noreferrer">Read the Tailnet user guide <span aria-hidden="true">↗</span></a>
	</div>
</div>

<style>
	button { border: 0; background: transparent; display: inline-grid; place-items: center; border-radius: 50%; color: var(--muted); padding: 0; flex-shrink: 0; }
	button:hover, .info[aria-expanded=true] { background: #e3edf5; color: var(--ink); }
	.info { width: 44px; height: 44px; }
	.info svg { width: 21px; height: 21px; }
	.close { width: 44px; height: 44px; margin-right: -.45rem; }
	.close svg { width: 20px; }
	.tailnet-info { position: fixed; inset: auto; margin: 0; padding: 0; overflow: visible; border: 1px solid #becbd6; border-radius: 12px; width: min(23rem, calc(100vw - 24px)); color: var(--ink); background: var(--surface); box-shadow: 0 10px 36px #142d4526; }
	.tailnet-info:not([data-side]) { visibility: hidden; }
	.tailnet-info::before { content: ''; display: block; position: absolute; left: var(--pointer-x); width: 13px; height: 13px; background: var(--surface); border: inherit; transform: translateX(-50%) rotate(45deg); }
	.tailnet-info:global([data-side="below"])::before { top: -8px; border-right: 0; border-bottom: 0; }
	.tailnet-info:global([data-side="above"])::before { bottom: -8px; border-left: 0; border-top: 0; }
	.inside { position: relative; overflow-y: auto; max-height: calc(100dvh - 28px); padding: 1.05rem 1.25rem 1.3rem; }
	header { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
	h3 { margin: 0; font-size: 1.18rem; font-weight: 700; letter-spacing: -.02em; }
	.inside p { font-size: .95rem; line-height: 1.5; margin: .58rem 0; color: var(--muted); }
	.inside a { display: inline-block; margin-top: .25rem; font-size: .95rem; font-weight: 670; }
</style>
