<script lang="ts">
  import { siteBase } from '#lib/site/base.ts';
  import { onDestroy } from 'svelte';
  import PageIntro from '#lib/site/PageIntro.svelte';
  import { rtcConfiguration } from '#lib/connect/rtc.ts';

  type Result = 'idle' | 'running' | 'possible' | 'limited' | 'local' | 'unsupported' | 'failed';
  let result = $state<Result>('idle');
  let host = $state(false);
  let reflexive = $state(false);
  let stunUsed = $state(false);
  let peer: RTCPeerConnection | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let run = 0;

  function close() {
    clearTimeout(timer);
    timer = undefined;
    if (peer) {
      peer.onicecandidate = null;
      peer.onicegatheringstatechange = null;
      peer.close();
      peer = null;
    }
  }
  function finish(id: number) {
    if (id !== run) return;
    close();
    result = reflexive ? 'possible' : !stunUsed && host ? 'local' : 'limited';
  }
  async function test() {
    const id = ++run;
    close();
    host = false;
    reflexive = false;
    result = 'running';
    if (typeof RTCPeerConnection === 'undefined') { result = 'unsupported'; return; }
    try {
      const config = rtcConfiguration();
      stunUsed = Boolean(config.iceServers?.length);
      const connection = new RTCPeerConnection(config);
      peer = connection;
      connection.onicecandidate = ({ candidate }) => {
        if (id !== run) return;
        if (!candidate) { finish(id); return; }
        if (candidate.type === 'host') host = true;
        if (candidate.type === 'srflx') reflexive = true;
      };
      connection.onicegatheringstatechange = () => {
        if (connection.iceGatheringState === 'complete') finish(id);
      };
      timer = setTimeout(() => finish(id), 12_000);
      connection.createDataChannel('network-check');
      await connection.setLocalDescription(await connection.createOffer());
    } catch {
      if (id === run && result === 'running') {
        close();
        result = 'failed';
      }
    }
  }
  onDestroy(() => { ++run; close(); });
</script>
<svelte:head>
  <title>Test network — RavenGate</title>
  <meta name="description" content="Check whether your browser can discover a possible direct WebRTC connection." />
</svelte:head>
<main class="page-shell">
  <PageIntro label="Connection diagnostics" title="Test your network." description="Check whether this browser can gather connection information before you start a transfer." />
  <div class="diagnostics">
    <section class="test" aria-labelledby="test-heading">
      <h2 id="test-heading">Check this browser</h2>
      <p>The check runs only when you start it. If a STUN server is configured, your browser contacts it to discover your public network address. RavenGate does not display or save the address here.</p>
      <button class="button primary" onclick={test} disabled={result === 'running'}>{result === 'running' ? 'Testing connection…' : result === 'idle' ? 'Run network test' : 'Run again'} <span aria-hidden="true">→</span></button>
      <div aria-live="polite" class="results">
        {#if result === 'running'}
          <p>Gathering connection information. This may take up to 12 seconds.</p>
        {:else if result !== 'idle'}
          <div class="outcome">
            {#if result === 'possible'}
              <h3>Direct transfer may be possible.</h3>
              <p>Try connecting with the other person. Your browser reached the STUN service. A connection to a particular recipient still depends on both networks.</p>
            {:else if result === 'local'}
              <h3>Local connection information found.</h3>
              <p>This installation uses local discovery without an external STUN service. Try connecting with both devices on the same network.</p>
            {:else if result === 'failed'}
              <h3>This browser couldn’t run the test.</h3>
              <p>Try again or use another browser.</p>
            {:else if result === 'unsupported'}
              <h3>WebRTC is unavailable.</h3>
              <p>Try a current desktop version of Chrome, Edge or Firefox.</p>
            {:else}
              <h3>Direct transfer may fail on your network.</h3>
              <p>The browser could not discover a public connection path. Try another trusted network or ask your IT team about peer-to-peer traffic.</p>
            {/if}
            {#if result !== 'unsupported' && result !== 'failed'}
              <details><summary>Technical details</summary><ul><li>Local candidates {host ? 'found' : 'not found'}</li><li>STUN discovery {!stunUsed ? 'not configured' : reflexive ? 'succeeded' : 'not confirmed'}</li></ul></details>
            {/if}
          </div>
        {/if}
      </div>
    </section>
    <aside class="explain">
      <p class="eyebrow">Understanding the result</p>
      <details><summary>Why connections can fail</summary>
      <p>A router with symmetric NAT uses a different public port for each destination. The address your device discovers may then be useless to the other person. Try a trusted mobile hotspot or ask your IT team about direct connections.</p>
      <p>Tailnet Mode can help teams already using Tailscale. A direct connection isn’t guaranteed. Tailscale may use a relay to carry encrypted traffic.</p></details>
      <a href={siteBase + '/help#connection'}>Read the connection guide →</a>
    </aside>
  </div>
</main>
<style>
  .explain a { display: inline-flex; align-items: center; min-height: 44px; }
  .diagnostics { display: grid; grid-template-columns: minmax(0,1.3fr) minmax(230px,.7fr); gap: clamp(2rem, 7vw, 7rem); max-width: 1100px; }
  .test,.explain { border-top: 1px solid var(--line); padding-top: 1.4rem; }
  summary { cursor: pointer; padding-block: .9rem; }
  h2 { font-size: 2.15rem; margin-bottom: .7rem; }
  p { color: var(--muted); }
  .eyebrow { color: var(--accent-dark); margin-bottom: .6rem; }
  .outcome { margin-top: 1.5rem; padding: 1.2rem; background: var(--surface); border-left: 3px solid var(--accent); }
  .outcome h3 { font-family: var(--display); font-weight: 400; font-size: 1.5rem; margin-bottom: .5rem; }
  .outcome ul { padding-left: 1.3rem; margin-bottom: 0; line-height: 1.7; }
  @media(max-width: 760px) { .diagnostics { grid-template-columns: 1fr; } }
</style>
