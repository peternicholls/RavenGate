<script lang="ts">
  import { siteBase } from '#lib/site/base.ts';
  const stages = [
    { title: 'Approve the editor', short: 'Approve', detail: 'Maya sends Theo a private link. She checks his verified email address before approving him.', route: 'Invitation and approval' },
    { title: 'Compare the code', short: 'Compare', detail: 'They compare a short code by email. Even the filenames stay private until both confirm a match.', route: 'Independent comparison' },
    { title: 'Send the footage', short: 'Transfer', detail: 'Theo accepts the files. The connection is encrypted. His computer checks that each file arrived intact.', route: 'Direct file transfer' }
  ];
  let stage = $state(0);
</script>

<section class="benefits" aria-labelledby="benefits-title">
  <div class="page-shell inner">
    <div class="section-top">
      <div>
        <p class="eyebrow">How peer-to-peer works</p>
        <h2 id="benefits-title">Where do your files go?</h2>
      </div>
      <p class="intro">Straight from your device to theirs. That’s peer-to-peer transfer. RavenGate never uploads your files to a third-party file server.</p>
    </div>

    <div class="example">
      <div class="example-head">
        <span class="eyebrow">Try the three steps</span>
        <span class="example-label">Example transfer</span>
      </div>
      <div class="diagram">
        <div class="person">
          <div aria-hidden="true" class="portrait"><svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linejoin="round" aria-hidden="true"><circle cx="40" cy="26" r="12"/><path d="M17 64v-2a23 23 0 0 1 46 0v2Z"/></svg></div>
          <strong>Maya</strong><span>Filmmaker</span>
        </div>
        <div class="path" aria-hidden="true">
          <span class="route-label">{stages[stage].route}</span>
          <svg viewBox="0 0 300 42" preserveAspectRatio="none">
            <path d="M2 21h290" stroke="currentColor" stroke-width="2" stroke-dasharray={stage === 2 ? '0' : '5 6'} vector-effect="non-scaling-stroke"/>
            <path d="m282 13 10 8-10 8" stroke="currentColor" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"/>
          </svg>
          <span class="path-caption">{stage === 2 ? 'Encrypted in transit' : stage === 1 ? 'Both people confirm' : 'Sender decides'}</span>
        </div>
        <div class="person">
          <div aria-hidden="true" class="portrait editor"><svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linejoin="round" aria-hidden="true"><circle cx="34" cy="26" r="12"/><path d="M45 43c-15-8-34 3-34 21h29"/><circle cx="57" cy="55" r="14"/><path d="m50 55 5 5 9-11"/></svg></div>
          <strong>Theo</strong><span>Editor</span>
        </div>
      </div>
      <div class="controls" role="group" aria-label="Example steps">
        {#each stages as item, index}
          <button type="button" aria-pressed={stage === index} onclick={() => { stage = index; }}>
            <span class="step-number">0{index + 1}</span> {item.short}
          </button>
        {/each}
      </div>
      <div class="explanation" aria-live="polite">
        <h3>{stages[stage].title}</h3>
        <p>{stages[stage].detail}</p>
      </div>
    </div>

    <div class="privacy">
      <div>
        <p class="eyebrow">Privacy by design</p>
        <h2>The link only lets someone ask.</h2>
      </div>
      <div class="privacy-copy">
        <p>Close an invitation at any time to stop new access. The link expires after 24 hours or when the transfer is complete.</p><p>RavenGate helps the two of you connect. It never receives, stores or forwards your files. If a direct connection fails, the transfer stops. Optional <a href={siteBase + '/help#tailnet'}>Tailnet Mode</a> can use a Tailscale relay.</p>
        <a href={siteBase + '/privacy'}>Check the privacy promise →</a>
      </div>
    </div>

    <div class="faq">
      <div><p class="eyebrow">Common questions</p><h2>Before you send.</h2></div>
      <div class="questions">
        <details>
          <summary>Do we both need to be online?</summary>
          <p>Yes. Your devices connect to each other and there is no stored copy to collect later. Keep both tabs open until the transfer finishes. You don’t need to install an app.</p>
        </details>
        <details>
          <summary>Who can receive my files?</summary>
          <p>During the private beta, both people need invited accounts. You can approve one verified recipient for each invitation. Once a file arrives, that person controls their copy.</p>
        </details>
        <details>
          <summary>Can RavenGate see what I send?</summary>
          <p>RavenGate handles sign-in and connection details. Your filenames and file contents pass directly to your recipient over the encrypted connection. <a href={siteBase + '/privacy'}>See what the service records</a>.</p>
        </details>
        <details>
          <summary>Can I restart an interrupted transfer?</summary>
          <p>Keep both tabs open. RavenGate tries to reconnect and asks you to compare a fresh code. With a supported folder and saved progress, the recipient can resume from a checked copy. Otherwise, restart the affected files. <a href={siteBase + '/help#restart'}>Recovery steps</a></p>
        </details>
        <details>
          <summary>What if our networks cannot connect?</summary>
          <p>RavenGate stops the transfer if it cannot establish a direct connection. <a href={siteBase + '/test-network'}>Test your network</a>, try another trusted network or ask your IT team about peer-to-peer traffic.</p>
        </details>
        <details>
          <summary>Can Tailscale relay my files?</summary>
          <p>Optional Tailnet Mode can help people on the same Tailscale network connect. Tailscale may route encrypted traffic through its DERP infrastructure, and the browser cannot reliably tell whether it has done so. <a href={siteBase + '/help#tailnet'}>Read the Tailnet guidance</a>.</p>
        </details>
        <details>
          <summary>How do I know the files arrived intact?</summary>
          <p>The receiving device compares a digital fingerprint of each file with the original. If they differ, the transfer stops and you see an error. <a href={siteBase + '/verify'}>Check a file yourself</a>.</p>
        </details>
      </div>
    </div>
    <div class="more">
      <a href={siteBase + '/help'}>How to send and receive</a>
      <a href={siteBase + '/technical'}>How the technology works</a>
      <a href={siteBase + '/support'}>Fix a transfer problem</a>
    </div>
    <div class="next">
      <p>Ready to send your files?</p>
      <a href={siteBase + '/app'} class="button primary">Start a transfer <span aria-hidden="true">↗</span></a>
    </div>
  </div>
</section>

<style>
  .benefits { background: var(--surface); border-block: 1px solid var(--line); }
  .inner { padding-block: clamp(3rem, 6vw, 6.5rem); }
  .section-top,.privacy,.faq { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(1.5rem, 5vw, 6rem); }
  .eyebrow { color: var(--accent-dark); margin-bottom: .7rem; }
  h2 { margin-bottom: 0; }
  .intro,.privacy-copy p,.questions p { color: var(--muted); }
  .intro { font-size: clamp(1.05rem, 1.6vw, 1.3rem); margin: 0; max-width: 48ch; }
  .example { margin-top: clamp(2rem, 4vw, 4rem); border: 1px solid var(--line); background: var(--paper); }
  .example-head { display: flex; justify-content: space-between; gap: .6rem; padding: .9rem clamp(1rem, 3vw, 2.5rem); border-bottom: 1px solid var(--line); align-items: center; }
  .example-head .eyebrow { margin: 0; }
  .example-label { color: var(--muted); font-size: .77rem; }
  .diagram { display: grid; grid-template-columns: minmax(75px, 1fr) minmax(0, 3fr) minmax(75px, 1fr); align-items: center; gap: clamp(.4rem, 2vw, 2rem); padding: clamp(1rem, 3vw, 2.5rem); }
  .person { display: grid; justify-items: center; gap: .15rem; text-align: center; }
  .portrait { width: min(100%, 112px); aspect-ratio: 1; border-radius: 50%; color: var(--ink); border: 1px solid #c4d1db; padding: .5rem; background: var(--surface); }
  .portrait svg { display: block; width: 100%; }
  .portrait.editor { color: #187457; }
  .person strong { font-family: var(--display); font-size: 1.2rem; margin-top: .35rem; }
  .person span,.path-caption { color: var(--muted); font-size: .78rem; }
  .path { display: grid; align-content: center; justify-items: center; color: var(--accent-dark); text-align: center; gap: .1rem; }
  .path svg { width: 100%; height: 42px; }
  .route-label { font-size: clamp(.72rem, 1.2vw, .95rem); font-weight: 650; line-height: 1.3; }
  .controls { display: flex; gap: .4rem; padding: 0 clamp(1rem, 3vw, 2.5rem); flex-wrap: wrap; }
  .controls button { border: 1px solid var(--line); color: var(--ink); background: transparent; padding: .65rem .85rem; min-height: 44px; font-size: .95rem; border-radius: 6px; }
  .controls button[aria-pressed='true'] { background: var(--deep); color: var(--surface); border-color: var(--deep); }
  .step-number { opacity: .75; margin-right: .2rem; }
  .explanation { padding: 1.2rem clamp(1rem, 3vw, 2.5rem) 1.5rem; min-height: 110px; }
  .explanation h3 { font: 630 1.5rem/1.2 var(--display); margin-bottom: .35rem; }
  .explanation p { color: var(--muted); margin: 0; max-width: 75ch; }
  .privacy,.faq { border-top: 1px solid var(--line); margin-top: clamp(3rem, 6vw, 6rem); padding-top: clamp(1.5rem, 3vw, 3rem); }
  .privacy-copy p { margin-bottom: .7rem; }
  .privacy-copy a,.questions a { font-weight: 600; }
  .questions details { border-bottom: 1px solid var(--line); }
  .questions details:first-child { border-top: 1px solid var(--line); }
  summary { cursor: pointer; padding: 1rem 1.8rem 1rem 0; position: relative; font-weight: 600; list-style: none; line-height: 1.45; }
  summary::-webkit-details-marker { display: none; }
  summary::after { content: '+'; position: absolute; right: .2rem; color: var(--accent-dark); font-size: 1.3rem; top: .85rem; }
  details[open] summary::after { content: '−'; }
  .questions p { margin-bottom: 1rem; }
  .more { display: flex; flex-wrap: wrap; gap: 1rem 2rem; margin-top: 2.5rem; font-weight: 630; }
  .next { margin-top: clamp(2.5rem, 5vw, 5rem); display: flex; justify-content: space-between; align-items: center; gap: 1rem; background: var(--deep); color: var(--surface); padding: clamp(1.2rem, 3vw, 2.4rem); }
  .next p { font: 630 clamp(1.6rem, 3vw, 2.6rem)/1.1 var(--display); letter-spacing: -.03em; margin: 0; }
  @media(max-width: 760px) {
    .section-top,.privacy,.faq { grid-template-columns: 1fr; gap: .8rem; }
    .diagram { grid-template-columns: minmax(65px, 1fr) minmax(0, 1.5fr) minmax(65px, 1fr); }
    .next { flex-wrap: wrap; }
  }
  @media(max-width: 380px) {
    .path-caption { display: none; }
    .controls button { padding-inline: .55rem; }
    .example-label { font-size: .7rem; }
  }
</style>
