<script lang="ts">
  import { siteBase } from '#lib/site/base.ts';
  import PageIntro from '#lib/site/PageIntro.svelte';
  let downloaded = $state(false);
  function browserFamily(): string {
    const agent = navigator.userAgent;
    if (/Edg\//.test(agent)) return 'Edge';
    if (/Firefox\//.test(agent)) return 'Firefox';
    if (/Chrome\//.test(agent)) return 'Chrome';
    if (/Safari\//.test(agent)) return 'Safari';
    return 'Other';
  }
  function download() {
    const report = { product: 'RavenGate', generatedAt: new Date().toISOString(), browser: browserFamily(), note: 'Add a description of the issue before sharing with your beta organiser.' };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ravengate-support.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    downloaded = true;
  }
</script>
<svelte:head><title>Support — RavenGate</title><meta name="description" content="Find help with RavenGate beta access and connection issues." /></svelte:head>
<main class="page-shell">
  <PageIntro label="Support" title="Get help." description="Your beta organiser can help with invitations, access and transfer issues." />
  <article class="prose">
    <h2>Transfer interrupted?</h2>
    <p>Keep both tabs open for the first 30 seconds. Compare the new code if one appears. If you refreshed, use the original files and saved folder when asked. Avoid moving a partial file or renaming it as complete.</p>
    <a href={siteBase + '/help#restart'}>See how to restart or resume →</a>
    <h2>Connection problems</h2>
    <p>Check both devices are online. Test the connection or try another trusted network.</p>
    <a class="button secondary" href={siteBase + '/test-network'}>Test network →</a>
    <h2 id="account">Account access</h2>
    <p>Use the same verified email address that was invited. If you registered by email, look in your inbox and spam folder for the email asking you to verify your address. Contact your organiser if access is still denied.</p>
    <h2>Share a support report</h2>
    <p>For a problem with a particular transfer, choose <strong>Download transfer log</strong> in the workspace before leaving it. The log records timings, byte counts, pauses and recovery attempts. It stays on your device. Review it before sharing.</p>
    <p>Download a small report containing the browser family and time. Review it and send it to your organiser through your usual channel. It excludes account details, join codes and file names.</p>
    <button class="button primary" onclick={download}>Download support report (browser and time) ↓</button>
    {#if downloaded}<p role="status">Report prepared for download.</p>{/if}
  </article>
</main>
<style>
  .prose h2:first-child { margin-top: 0; }
  .prose h2 { margin-top: 1.25rem; }
</style>
