<script lang="ts">
	import { siteBase } from '#lib/site/base.ts';
	import { onMount } from 'svelte';
	import { goto, replaceState } from '$app/navigation';
	import { parseInvite, rememberInvite } from '#lib/workspace/invite.ts';

	let problem = $state('');
	onMount(() => {
		const invite = parseInvite(location.href, location.origin + siteBase);
		const hadLink = !!location.hash;
		replaceState(siteBase + '/join', {});
		if (hadLink && !invite) {
			problem = 'This invitation looks incomplete. Ask the sender to copy the entire link again.';
			return;
		}
		try {
			if (invite) rememberInvite(sessionStorage, invite);
			else sessionStorage.setItem('ravengate.mode', 'receive');
			void goto(siteBase + '/app', { replaceState: true });
		} catch {
			problem = 'This browser has blocked temporary storage. Open your workspace and paste the invitation there.';
		}
	});
</script>

<svelte:head>
	<title>Join a share — RavenGate</title>
	<meta name="robots" content="noindex,nofollow" />
	<meta name="referrer" content="no-referrer" />
</svelte:head>
<main class="page-shell prose" style="padding-top:5rem">
	<p class="eyebrow">Receive files</p>
	<h1>Join a share</h1>
	{#if problem}
		<p class="notice" role="alert">{problem}</p>
		<a href={siteBase + '/app'} class="button primary">Open workspace</a>
	{:else}
		<p role="status">Checking your invitation…</p>
	{/if}
</main>
