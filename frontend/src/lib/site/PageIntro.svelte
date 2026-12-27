<script lang="ts">
  let { label, title, description }: { label: string; title: string; description?: string } = $props();
</script>
<header class="intro">
  <p class="eyebrow">{label}</p>
  <h1>{title}</h1>
  {#if description}<p class="description">{description}</p>{/if}
</header>
<style>
  .intro { padding-block: clamp(2.5rem, 5vw, 4.8rem) clamp(1.75rem, 4vw, 3.5rem); }
  .eyebrow { color: var(--accent-dark); margin-bottom: 1rem; }
  h1 { font-size: clamp(2.4rem, 4.8vw, 4.5rem); letter-spacing: -.045em; margin-bottom: 1rem; }
  .description { max-width: 46rem; color: var(--muted); font-size: clamp(1.05rem, 1.7vw, 1.3rem); margin-bottom: 0; }
</style>
