<script lang="ts">
  import { siteBase } from '#lib/site/base.ts';
  import '../lib/site/theme.css';
  import Brand from '#lib/site/Brand.svelte';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { getSession, logout, needsSignOut, signedInHere, type Session } from '#lib/account.ts';
  import type { LayoutProps } from './$types';

  let { children }: LayoutProps = $props();
  let session = $state<Session | null>(null);
  let workspace = $derived(page.url.pathname.slice(siteBase.length) === '/app');
  let guideTarget = $derived(workspace ? '_blank' : undefined);
  let signingOut = $state(false);
  let accountError = $state('');
  let pendingLogout = $state(false);
  const incomplete = 'Transfers are stopped on this device. The service could not confirm sign-out. Reconnect and retry before leaving this device.';
  onMount(() => {
    const refresh = () => {
      pendingLogout = needsSignOut();
      if (pendingLogout) { session = null; accountError = incomplete; }
      else if (!signingOut) {
        accountError = '';
        if (!signedInHere()) session = null;
      }
    };
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  });
  $effect(() => {
    const path = page.url.pathname.slice(siteBase.length);
    if (pendingLogout || signingOut || (path !== '/app' && path !== '/login' && !signedInHere())) return;
    let active = true;
    void getSession().then((value) => { if (active) session = value; })
      .catch(() => { if (active) session = null; });
    return () => { active = false; };
  });
  async function signOut() {
    signingOut = true;
    accountError = '';
    session = null;
    try { await logout(); window.location.replace(siteBase + '/'); }
    catch { pendingLogout = true; accountError = incomplete; }
    finally { signingOut = false; }
  }
</script>
<svelte:head>
  <link rel="icon" href={siteBase + '/mark.svg'} type="image/svg+xml" />
  <meta name="theme-color" content="#f7fafc" />
</svelte:head>
<a href="#content" class="skip-link">Skip to content</a>
{#if workspace}<span id="new-tab" class="sr-only">Opens in a new tab</span>{/if}
<header class="site-header">
  <div class="page-shell header-inner">
    <a href={siteBase + '/'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer" class="brand-link" aria-label="RavenGate home"><Brand /></a>
    <nav aria-label="Main navigation">
      <a href={siteBase + '/help'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer" aria-current={page.url.pathname.slice(siteBase.length) === '/help' ? 'page' : undefined}>How it works</a>
      <a href={siteBase + '/privacy'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer" aria-current={page.url.pathname.slice(siteBase.length) === '/privacy' ? 'page' : undefined}>Privacy</a>
      <a href={siteBase + '/test-network'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer" aria-current={page.url.pathname.slice(siteBase.length) === '/test-network' ? 'page' : undefined}>Test network</a>
      <a href={siteBase + '/support'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer" aria-current={page.url.pathname.slice(siteBase.length) === '/support' ? 'page' : undefined}>Support</a>
    </nav>
    <div class="account-nav">
      {#if pendingLogout || signingOut}
        <button class="button primary" disabled={signingOut} onclick={signOut}>{signingOut ? 'Signing out…' : 'Retry sign out'}</button>
      {:else if session?.user}
        {#if !workspace}<a class="button primary" href={siteBase + '/app'}>Workspace</a>{/if}
        <button class="signout" onclick={signOut} disabled={signingOut}>Sign out</button>
      {:else}
        <a class="button primary" href={siteBase + '/login'}>Sign in</a>
      {/if}
    </div>
  </div>
  {#if accountError}<p class="account-error" role="alert">{accountError}</p>{/if}
</header>
<div id="content" tabindex="-1">{@render children()}</div>
<footer class="site-footer">
  <div class="page-shell footer-inner">
    <div><a href={siteBase + '/'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer" class="brand-link" aria-label="RavenGate home"><Brand compact /></a><p>Private file transfer, person to person.</p></div>
    <nav aria-label="Footer navigation">
      <a href={siteBase + '/help'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer">Help</a><a href={siteBase + '/privacy'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer">Privacy</a><a href={siteBase + '/technical'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer">Technology</a><a href={siteBase + '/verify'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer">Verify a file</a><a href={siteBase + '/support'} aria-describedby={workspace ? "new-tab" : undefined} target={guideTarget} rel="noreferrer">Support</a>
    </nav>
    <span class="eyebrow beta">Private beta</span>
  </div>
</footer>
<style>
  .site-header { border-bottom: 1px solid var(--line); background: var(--surface); }
  .header-inner { min-height: 78px; display: flex; align-items: center; gap: clamp(1rem, 4vw, 4rem); }
  .brand-link { display: inline-flex; text-decoration: none; color: var(--ink); }
  .header-inner nav { display: flex; align-items: center; gap: clamp(.85rem, 2.7vw, 2.5rem); margin-left: auto; }
  nav a { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; color: var(--ink); font-size: .99rem; font-weight: 610; text-decoration: none; }
  nav a:hover,nav a[aria-current='page'] { color: var(--accent-dark); text-decoration: underline; text-underline-offset: .3em; }
  .account-nav { display: flex; align-items: center; gap: .75rem; }
  .account-nav .button { min-height: 44px; padding: .55rem .9rem; }
  .signout { min-height: 44px; background: transparent; color: var(--muted); border: 0; text-decoration: underline; text-underline-offset: .2em; font-size: .85rem; }
  .account-error { margin: 0; padding: .75rem max(4vw,1rem); color: var(--accent-dark); background: #fff3ef; font-weight: 600; }
  .site-footer { border-top: 1px solid var(--line); margin-top: clamp(3.5rem, 8vw, 8rem); }
  .footer-inner { display: flex; align-items: center; justify-content: space-between; gap: 1.5rem; padding-block: 2rem; }
  .footer-inner p { color: var(--muted); font-size: .87rem; margin: .25rem 0 0; }
  .footer-inner nav { display: flex; gap: 1.3rem; }
  .beta { color: var(--muted); }
  @media(max-width: 930px) {
    .header-inner { flex-wrap: wrap; gap: .4rem 1rem; padding-block: .7rem; }
    .header-inner nav { order: 3; flex-wrap: wrap; justify-content: space-between; margin: 0; width: 100%; padding: .35rem 0 .15rem; }
    .account-nav { margin-left: auto; }
    .header-inner nav a { font-size: clamp(.78rem, 3.6vw, .94rem); }
    .header-inner nav { gap: .45rem; }
    .footer-inner { align-items: flex-start; flex-wrap: wrap; }
    .footer-inner nav { flex-wrap: wrap; }
  }
</style>
