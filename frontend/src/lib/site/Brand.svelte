<script lang="ts">
  let { compact = false }: { compact?: boolean } = $props();
</script>
<span class={compact ? "brand compact" : "brand"}>
  <svg viewBox="0 0 42 42" aria-hidden="true" class="mark">
    <path fill="currentColor" d="M3 29 14 12l10-5-5 11 12-6 8-1-8 8-9 4-7 11-1-8-8 7 3-8z"/>
    <path d="m11 27 9-9m-5 12 7-9m3-5 7-3" fill="none" stroke="var(--paper)" stroke-width="1.1"/>
    <circle cx="29.5" cy="16" r="1" fill="var(--paper)"/>
  </svg>
  <span>RavenGate<span class="dot">.</span></span>
</span>
<style>
  .brand { display: inline-flex; align-items: center; gap: .45rem; font: 780 1.6rem/1 var(--display); letter-spacing: -.045em; color: var(--ink); white-space: nowrap; }
  .mark { width: 42px; height: 42px; flex: none; }
  .dot { color: var(--accent); }
  .compact { font-size: 1.3rem; }
  .compact .mark { width: 34px; height: 34px; }
</style>
