<script lang="ts">
  import { siteBase } from '#lib/site/base.ts';
  import { onMount } from 'svelte';
  import PageIntro from '#lib/site/PageIntro.svelte';
  import { getSession, type Session } from '#lib/account.ts';

  let session = $state<Session | null>(null);
  let loading = $state(true);
  let error = $state('');
  let verified = $state(false);
  let receiving = $state(false);
  let localDemo = $state(false);
  const errors: Record<string, string> = {
    unavailable: 'This sign-in method is currently unavailable. Try another available method or contact your beta organiser.',
    denied: 'This account does not have access to the beta. Contact your organiser if you expect an invitation.',
    unverified: 'Verify your email using the link sent by the identity provider, then sign in again.',
    failed: 'Sign-in could not be completed. Please try again.'
  };
  onMount(() => {
    try {
      const pending = JSON.parse(sessionStorage.getItem('ravengate.invitation') || 'null');
      receiving = pending?.until > Date.now() || sessionStorage.getItem('ravengate.mode') === 'receive';
    } catch { /* A blocked store still permits ordinary sign-in. */ }
    localDemo = ['localhost', '127.0.0.1'].includes(window.location.hostname) && window.location.port === '9443';
    const params = new URLSearchParams(window.location.search);
    error = errors[params.get('error') ?? ''] ?? '';
    verified = params.get('verified') === '1';
    void getSession().then((value) => { session = value; })
      .catch(() => { error ||= 'The sign-in service is unavailable. Please try again shortly.'; })
      .finally(() => { loading = false; });
  });
</script>
<svelte:head>
  <title>Sign in — RavenGate</title>
  <meta name="description" content="Sign in to the RavenGate private beta workspace." />
</svelte:head>
<main class="page-shell">
  <PageIntro label="Account access" title={receiving ? 'Sign in to continue receiving files' : 'Sign in to transfer files'} description="Use the email address invited to the beta. Both people sign in so you can check who’s on the other end before you connect." />
  <div class="access">
    <section class="form" aria-label="Sign-in options">
      {#if error}
        <div class="notice denial">
          <p role="alert">{error}</p>
          <a href={siteBase + '/support#account'}>Account help</a>
        </div>
        {#if !session && !loading}<button class="button secondary" onclick={() => location.reload()}>Retry sign-in options</button>{/if}
      {/if}
      {#if verified}<p class="success" role="status">Verification link opened. Sign in to confirm your account.</p>{/if}
      {#if loading}
        <p role="status">Checking available sign-in methods…</p>
      {:else if session?.user}
        <h2>You're signed in.</h2>
        <p>Continue as <strong>{session.user.email}</strong>.</p>
        <a class="button primary" href={siteBase + '/app'}>Open workspace <span aria-hidden="true">→</span></a>
      {:else if session && session.providers.length}
        <h2>Choose a sign-in method</h2>
        {#if siteBase === '/ravengate'}
          <p class="notice"><strong>Device trial.</strong> Use a different test account on each device. Your organiser has the test email and password. Use sample files for this trial.</p>
        {/if}
        {#if localDemo}<p class="trial"><strong>Local test only.</strong> Apple and Google are simulated here. Use the supplied test accounts only.</p>{/if}
        <div class="providers">
          {#if session.providers.includes('email')}
            <a class="button provider" href={siteBase + '/auth/login/email'} data-sveltekit-reload><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><rect width="20" height="15" x="2" y="4.5" rx="2"/><path d="m3 6 9 7 9-7"/></svg> Continue with email</a>
          {/if}
          {#if session.providers.includes('apple')}
            <a class="social" href={siteBase + '/auth/login/apple'} data-sveltekit-reload><img src={siteBase + '/sign-in/apple.png'} width="225" height="50" alt="Sign in with Apple" /></a>
          {/if}
          {#if session.providers.includes('google')}
            <a class="social" href={siteBase + '/auth/login/google'} data-sveltekit-reload><img src={siteBase + '/sign-in/google.png'} width="225" height="50" alt="Sign in with Google" /></a>
          {/if}
        </div>
        {#if session.registration}
          <div class="register"><h3>New to RavenGate?</h3><p>Create an account with your invited email address and follow the verification link.</p>
            <a class="button secondary" href={siteBase + '/auth/login/register'} data-sveltekit-reload>Create account <span aria-hidden="true">→</span></a></div>
        {/if}
      {:else if !error}
        <p class="notice" role="status">Sign-in is unavailable until the identity service is configured. Contact your beta organiser.</p><a href={siteBase + '/support#account'}>Account help</a>
      {/if}
    </section>
    <aside class="side">
      <p class="eyebrow">Account safety</p>
      <h2>{receiving ? 'Check who’s sending the files.' : 'Check who’s receiving your files.'}</h2>
      <p>{receiving ? 'Check the sender’s verified email before requesting access.' : 'An invitation link lets someone ask to connect. You decide who gets access.'} Compare the short code with the other person by email before any file details are shared.</p>
      <a href={siteBase + '/privacy'}>Read about your data →</a>
      {#if localDemo}
        <div class="local-demo">
          <p class="eyebrow">Local accounts</p>
          <p>Try registration with <strong>beta-owner-register@example.test</strong>. Open the local inbox to verify it.</p>
          <p>For a two-person trial, use <strong>beta-sender@example.test</strong> and <strong>beta-receiver@example.test</strong> in separate browser profiles. The local passwords are in <code>.artifacts/beta-runtime/accounts.json</code>.</p>
          <a href="http://127.0.0.1:8025" target="_blank" rel="noreferrer">Open local verification inbox ↗</a>
        </div>
      {/if}
    </aside>
  </div>
</main>
<style>
  .access { display: grid; grid-template-columns: minmax(0, 1fr) minmax(230px, .65fr); gap: clamp(2rem, 8vw, 8rem); max-width: 1040px; }
  .form,.side { border-top: 1px solid var(--line); padding-top: 1.5rem; }
  .form h2,.side h2 { font-size: 2rem; margin-bottom: .75rem; }
  .side .eyebrow { color: var(--accent-dark); margin-bottom: .8rem; }
  .side p,.register p { color: var(--muted); }
  .providers { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr)); gap: .8rem; margin-top: 1.4rem; }
  .provider { grid-column: 1 / -1; background: var(--deep); color: white; height: 50px; font-size: 1.06rem; }
  .provider:hover { background: var(--ink); }
  .provider svg { width: 1.35rem; }
  .social { display: flex; justify-content: center; align-items: center; border-radius: 6px; }
  .social img { width: 100%; height: auto; display: block; max-width: 280px; }
  .social:hover { opacity: .84; }
  .denial { margin-bottom: 1.5rem; }
  .denial p { margin-bottom: .35rem; }
  .trial { color: var(--muted); }
  .form .notice, .trial { font-size: .92rem; }
  .register { margin-top: 2rem; border-top: 1px solid var(--line); padding-top: 1.5rem; }
  .register h3 { margin-bottom: .3rem; font-family: var(--display); font-size: 1.5rem; font-weight: 630; }
  .local-demo { margin-top: 1.5rem; padding-top: 1.4rem; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
  .local-demo p { font-size: .9rem; }
  .local-demo code { font-size: .85em; }
  .success { padding: 1rem; border-left: 3px solid var(--deep); background: #e4ebdf; }
  @media(max-width: 700px) { .access { grid-template-columns: 1fr; } }
  @media(max-width: 500px) { .providers { width: min(100%, 280px); margin-inline: auto; } }
</style>
