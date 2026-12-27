<script lang="ts">
  import { siteBase } from './base.ts';

  let { compact = false }: { compact?: boolean } = $props();
</script>
<span class={compact ? "brand compact" : "brand"}>
  <img class="mark" src={siteBase + '/mark.svg'} alt="" />
  <span>RavenGate<span class="dot">.</span></span>
</span>
<style>
  .brand { display: inline-flex; align-items: center; gap: .45rem; font: 780 1.6rem/1 var(--display); letter-spacing: -.045em; color: var(--ink); white-space: nowrap; }
  .mark { width: 42px; height: 42px; object-fit: contain; flex: none; }
  .dot { color: var(--accent); }
  .compact { font-size: 1.3rem; }
  .compact .mark { width: 34px; height: 34px; }
</style>
