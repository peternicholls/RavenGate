<script lang="ts">
  import { siteBase } from '#lib/site/base.ts';
  import { page } from '$app/state';
  import PageIntro from '#lib/site/PageIntro.svelte';
</script>
<svelte:head><title>Page unavailable — RavenGate</title></svelte:head>
<main class="page-shell">
  <PageIntro label={'Error ' + page.status} title={page.status === 404 ? 'Page not found' : 'This page is unavailable.'} description="The address may have changed, or the service may be temporarily unavailable." />
  <div class="exits">
    <a class="button primary" href={siteBase + '/'} data-sveltekit-reload>Return home →</a>
    <a href={siteBase + '/help'}>Help</a>
  </div>
</main>
<style>
  .exits { display: flex; align-items: center; flex-wrap: wrap; gap: 1rem; }
</style>
