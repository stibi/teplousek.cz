<script lang="ts">
  import { formatNumber } from '../lib/domain/dose.ts';
  import type { Product } from '../lib/domain/types.ts';

  // Ilustrace balení. Není to fotografie skutečného obalu – jakmile budou k dispozici
  // fotky s vyřešenými právy, stačí u přípravku vyplnit `image` (soubor v public/leky/).
  let { product, size = 96 }: { product: Product; size?: number } = $props();

  const brand = $derived(product.name.split(' ')[0] ?? product.name);
  const strength = $derived(
    product.strength.kind === 'perMl'
      ? `${formatNumber(product.strength.mgPerMl)} mg/ml`
      : `${formatNumber(product.strength.mgPerUnit)} mg`,
  );
</script>

{#if product.image}
  <img class="art" src={product.image} alt="" width={size} height={size} loading="lazy" />
{:else}
  <svg
    class="art {product.substance}"
    viewBox="0 0 120 120"
    width={size}
    height={size}
    aria-hidden="true"
  >
    {#if product.form === 'suspension'}
      <rect class="cap" x="45" y="6" width="30" height="16" rx="4" />
      <rect class="glass" x="50" y="20" width="20" height="10" />
      <rect class="glass" x="30" y="28" width="60" height="86" rx="12" />
      <rect class="label" x="30" y="50" width="60" height="46" />
      <rect class="stripe" x="30" y="50" width="60" height="6" />
      <text x="60" y="73" class="brand">{brand}</text>
      <text x="60" y="88" class="strength">{strength}</text>
    {:else if product.form === 'suppository'}
      <rect class="box" x="10" y="34" width="100" height="62" rx="8" />
      <rect class="stripe" x="10" y="34" width="100" height="10" rx="5" />
      <text x="60" y="64" class="brand">{brand}</text>
      <text x="60" y="80" class="strength">{strength}</text>
      <path class="supp" d="M22 112 v-12 a7 7 0 0 1 14 0 v12 z" />
      <path class="supp" d="M42 112 v-12 a7 7 0 0 1 14 0 v12 z" />
    {:else}
      <rect class="box" x="10" y="30" width="100" height="62" rx="8" />
      <rect class="stripe" x="10" y="30" width="100" height="10" rx="5" />
      <text x="60" y="60" class="brand">{brand}</text>
      <text x="60" y="76" class="strength">{strength}</text>
      <circle class="pill" cx="30" cy="106" r="8" />
      <circle class="pill" cx="52" cy="106" r="8" />
      <line class="score" x1="24" y1="106" x2="36" y2="106" />
      <line class="score" x1="46" y1="106" x2="58" y2="106" />
    {/if}
  </svg>
{/if}

<style>
  .art {
    display: block;
    flex: none;
    --main: var(--para);
    --soft: var(--para-soft);
  }
  .art.ibuprofen {
    --main: var(--ibu);
    --soft: var(--ibu-soft);
  }
  img.art {
    object-fit: contain;
    border-radius: 12px;
  }
  .cap,
  .stripe {
    fill: var(--main);
  }
  .glass {
    fill: color-mix(in srgb, var(--main) 35%, var(--surface));
  }
  .label,
  .box {
    fill: var(--surface);
    stroke: var(--main);
    stroke-width: 2;
  }
  .label {
    stroke: none;
  }
  .supp,
  .pill {
    fill: var(--surface);
    stroke: var(--main);
    stroke-width: 2;
  }
  .score {
    stroke: var(--main);
    stroke-width: 1.5;
  }
  text {
    text-anchor: middle;
    font-family: inherit;
    fill: var(--text);
  }
  .brand {
    font-size: 12.5px;
    font-weight: 800;
  }
  .strength {
    font-size: 10.5px;
    font-weight: 700;
    fill: var(--muted);
  }
</style>
