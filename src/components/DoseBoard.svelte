<script lang="ts">
  // Zkušební rozvržení „vše na jedné obrazovce“: stejná kalkulačka jako Calculator.svelte,
  // ale ve sloupcích vedle sebe. Na úzké obrazovce se sloupce skládají pod sebe.
  import { onMount, type Snippet } from 'svelte';
  import { PRODUCTS, productById, substanceById } from '../lib/domain/data.ts';
  import { doseRange, eligibility, formatAge, formatNumber, productDose } from '../lib/domain/dose.ts';
  import type { ProductForm } from '../lib/domain/types.ts';
  import { FORM_PLURAL, amountLabel, dailyAmount, mgOf, parseDecimal, strengthLabel } from '../lib/format.ts';
  import DoseExplain from './DoseExplain.svelte';
  import ProductArt from './ProductArt.svelte';

  let { children }: { children?: Snippet } = $props();

  const FORMS: ProductForm[] = ['suspension', 'suppository', 'tablet'];
  const STORAGE_KEY = 'teplousek.kalkulacka.v1';

  let form = $state<ProductForm>('suspension');
  let productId = $state('');
  let weightText = $state('');
  let loaded = $state(false);

  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      const product = productById(saved?.productId ?? '');
      if (product) {
        productId = product.id;
        form = product.form;
      }
      if (typeof saved?.weight === 'string') weightText = saved.weight;
    } catch {
      // bez uložené volby se nic neděje
    }
    loaded = true;
  });
  $effect(() => {
    const snapshot = JSON.stringify({ productId, weight: weightText });
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, snapshot);
    } catch {
      // úložiště nedostupné
    }
  });

  const product = $derived(productId ? productById(productId) : undefined);
  const substance = $derived(product ? substanceById(product.substance) : undefined);
  const weight = $derived(parseDecimal(weightText));
  const weightValid = $derived(weightText.trim() !== '' && Number.isFinite(weight) && weight >= 2 && weight <= 150);

  const result = $derived.by(() => {
    if (!product || !substance || !weightValid) return undefined;
    const check = eligibility(substance, product, weight, undefined);
    const range = doseRange(substance, weight);
    const dose = productDose(product, substance, weight);
    if (!check.ok) return { kind: 'blocked' as const, problems: check.problems };
    if (dose.kind === 'unsuitable') return { kind: 'unsuitable' as const, reason: dose.reason };
    const amount = dose.kind === 'liquid' ? dose.maxMl : dose.units;
    const minAmount = dose.kind === 'liquid' ? dose.minMl : dose.units;
    return {
      kind: 'ok' as const,
      amount,
      minAmount,
      mg: mgOf(product, amount),
      daily: Math.min(dailyAmount(product, range.maxDailyMg), substance.maxDosesPerDay * amount),
    };
  });

  function step(delta: number) {
    const base = Number.isFinite(weight) && weightText.trim() !== '' ? weight : 10 - delta;
    const next = Math.min(150, Math.max(2, Math.round((base + delta) * 2) / 2));
    weightText = formatNumber(next);
  }
</script>

<div class="board">
  <section class="col pick">
    <h2><span class="num">1</span> Jaký lék máte doma?</h2>
    <div class="forms" role="tablist" aria-label="Forma léku">
      {#each FORMS as f}
        <button type="button" role="tab" aria-selected={form === f} class:active={form === f} onclick={() => (form = f)}>
          {FORM_PLURAL[f]}
        </button>
      {/each}
    </div>
    <div class="list">
      {#each PRODUCTS.filter((p) => p.form === form) as p}
        <button type="button" class="item" class:on={p.id === productId} aria-pressed={p.id === productId} onclick={() => (productId = p.id)}>
          <ProductArt product={p} size={34} />
          <strong>{p.name}</strong>
          <span class="muted">{strengthLabel(p)}</span>
        </button>
      {/each}
    </div>

    <h2 class="second"><span class="num">2</span> Kolik dítě váží?</h2>
    <div class="weight">
      <button type="button" class="round" onclick={() => step(-0.5)} aria-label="Ubrat půl kila">−</button>
      <label class="weight-field">
        <span class="sr">Hmotnost dítěte v kilogramech</span>
        <input type="text" inputmode="decimal" placeholder="0" bind:value={weightText} autocomplete="off" />
        <span class="unit">kg</span>
      </label>
      <button type="button" class="round" onclick={() => step(0.5)} aria-label="Přidat půl kila">+</button>
    </div>
    {#if weightText.trim() !== '' && !weightValid}
      <p class="warn">Zadejte hmotnost v kilogramech, například 12,5.</p>
    {/if}
  </section>

  <section class="col result" aria-live="polite">
    <h2><span class="num">3</span> Správná dávka</h2>
    {#if !product || !substance}
      <p class="muted">Vyberte lék a zadejte váhu. Dávku hned uvidíte tady.</p>
    {:else if !result}
      <p class="muted">Ještě zadejte, kolik dítě váží.</p>
    {:else if result.kind === 'blocked'}
      <p class="danger">
        <strong>{product.name} není pro dítě s váhou {formatNumber(weight)} kg určen.</strong>
        {result.problems.join(' ')} Zkuste jiný lék, nebo se poraďte s lékařem či lékárníkem.
      </p>
    {:else if result.kind === 'unsuitable'}
      <p class="warn">
        <strong>Tímto lékem nejde správnou dávku pro {formatNumber(weight)} kg odměřit.</strong>
        {#if result.reason === 'too-strong'}Je příliš silný.{:else if result.reason === 'too-weak'}Je příliš slabý.{/if}
        Vyberte prosím jiný lék nebo jinou sílu.
      </p>
    {:else}
      <div class="dose">
        <ProductArt {product} size={92} />
        <div>
          <p class="dose-label">Podejte</p>
          <p class="dose-value">{amountLabel(product, result.amount)}</p>
          <p class="muted">
            {product.name} · <span class="nw">{formatNumber(result.mg, 0)} mg</span>{#if result.minAmount !== result.amount}
              <br />Stačí i méně, nejméně {amountLabel(product, result.minAmount)}.{/if}
          </p>
        </div>
      </div>

      <ul class="rules">
        <li>
          <span class="ico" aria-hidden="true">⏱</span>
          <span>Další dávku nejdříve <strong>za {substance.minIntervalHours} hodin</strong>.</span>
        </li>
        <li>
          <span class="ico" aria-hidden="true">🌙</span>
          <span>
            Za 24 hodin <strong>nejvýše {substance.maxDosesPerDay}×</strong>, dohromady nejvýše
            <strong>{amountLabel(product, result.daily)}</strong>.
          </span>
        </li>
        {#if product.form === 'suspension'}
          <li>
            <span class="ico" aria-hidden="true">🧴</span>
            <span>Lahvičku protřepejte. Odměřte stříkačkou nebo odměrkou z balení, ne lžičkou.</span>
          </li>
        {:else if product.form === 'suppository'}
          <li>
            <span class="ico" aria-hidden="true">🤲</span>
            <span>Po zavedení čípku stiskněte dítěti hýždě na 1–2 minuty k sobě.</span>
          </li>
        {/if}
        <li>
          <span class="ico" aria-hidden="true">📅</span>
          <span>Trvá-li horečka déle než 3 dny, jděte k lékaři.</span>
        </li>
      </ul>

      {#if product.strength.kind === 'perMl' && product.strength.mgPerMl >= 40}
        <p class="warn">
          <strong>Pozor na sílu.</strong> Tento sirup je dvakrát silnější než běžný dětský sirup s
          ibuprofenem. Zkontrolujte, že na krabičce je opravdu {strengthLabel(product)}.
        </p>
      {/if}
      {#if product.minAgeMonths}
        <p class="warn">Tento lék je určen dětem od {formatAge(product.minAgeMonths)}.</p>
      {/if}
      {#if weight < 8}
        <p class="danger">
          <strong>Je dítěti méně než 3 měsíce?</strong> Pak lék nepodávejte a s horečkou jeďte hned
          k lékaři.
        </p>
      {/if}

      <a class="cta" href={`/denik/?lek=${product.id}`}>Zapsat dávku do deníku</a>
    {/if}
  </section>

  <section class="col how">
    {#if product && substance && result?.kind === 'ok'}
      <DoseExplain compact {product} {substance} {weight} amount={result.amount} minAmount={result.minAmount} daily={result.daily} />
    {:else}
      <h3>Jak dávku spočítáme</h3>
      <p class="muted">
        Dávka se počítá z váhy dítěte. Jakmile vyberete lék a zadáte váhu, uvidíte tady celý výpočet
        krok za krokem.
      </p>
    {/if}
  </section>

  <section class="col safety">
    {#if substance}
      <div class="avoid">
        <h3>{substance.name} nepodávejte, když</h3>
        <ul>
          {#each substance.warnings as w}<li>{w}</li>{/each}
        </ul>
      </div>
    {:else}
      <div class="avoid">
        <h3>Kdy lék nepodávat</h3>
        <p class="muted">Po výběru léku tady uvidíte, kdy se nesmí podat.</p>
      </div>
    {/if}
    {@render children?.()}
  </section>
</div>

<style>
  .board {
    display: grid;
    gap: 14px;
    grid-template-columns: 1fr;
    padding-bottom: 12px;
  }
  .col {
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    padding: 1.1rem;
    min-width: 0;
  }
  .safety {
    background: none;
    box-shadow: none;
    padding: 0;
    display: grid;
    gap: 14px;
    align-content: start;
  }
  @media (min-width: 1100px) {
    .board {
      grid-template-columns: minmax(250px, 0.8fr) minmax(290px, 1fr) minmax(320px, 1.2fr) minmax(280px, 1fr);
      height: 100%;
      min-height: 0;
    }
    .col {
      overflow: auto;
    }
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0 0 0.75rem;
    font-size: 1.15rem;
  }
  h2.second {
    margin-top: 1.1rem;
  }
  h3 {
    margin: 0 0 0.5rem;
  }
  p {
    margin: 0;
  }
  .num {
    display: inline-grid;
    place-items: center;
    width: 1.8rem;
    height: 1.8rem;
    border-radius: 50%;
    background: var(--primary-soft);
    color: var(--primary);
    font-size: 0.95rem;
    flex: none;
  }
  .forms {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    background: var(--surface-2);
    border-radius: 12px;
    padding: 4px;
  }
  .forms button {
    background: none;
    min-height: 2.3rem;
    padding: 0.2rem;
    border-radius: 9px;
    color: var(--muted);
    font-size: 0.95rem;
  }
  .forms button.active {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }
  .list {
    display: grid;
    gap: 2px;
    margin-top: 0.5rem;
  }
  .item {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.6rem;
    min-height: 0;
    padding: 0.2rem 0.6rem 0.2rem 0.3rem;
    background: none;
    border: 2px solid transparent;
    border-radius: 12px;
    text-align: left;
    font-size: 0.95rem;
    line-height: 1.2;
  }
  .item .muted {
    font-size: 0.85rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .item:hover {
    background: var(--bg);
  }
  .item.on {
    background: var(--primary-soft);
    border-color: var(--primary);
  }
  .weight {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.6rem;
  }
  .round {
    width: 2.7rem;
    height: 2.7rem;
    min-height: 0;
    padding: 0;
    border-radius: 50%;
    font-size: 1.5rem;
    line-height: 1;
    flex: none;
  }
  .weight-field {
    position: relative;
    margin: 0;
    flex: 1;
    max-width: 11rem;
  }
  .weight-field input {
    margin: 0;
    min-height: 0;
    height: 3.6rem;
    font-size: 1.9rem;
    font-weight: 800;
    text-align: center;
    padding: 0 2.2rem 0 0.4rem;
    border-radius: 16px;
  }
  .unit {
    position: absolute;
    right: 0.7rem;
    top: 50%;
    transform: translateY(-50%);
    color: var(--muted);
    font-size: 1.1rem;
    pointer-events: none;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .dose {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    background: var(--primary-soft);
    border-radius: 18px;
    padding: 0.9rem;
  }
  .nw {
    white-space: nowrap;
  }
  .dose-label {
    font-weight: 700;
    color: var(--primary);
  }
  .dose-value {
    font-size: 3rem;
    font-weight: 800;
    line-height: 1.05;
    margin: 0.1rem 0 0.3rem;
  }
  .rules {
    list-style: none;
    padding: 0;
    margin: 0.9rem 0 0;
    display: grid;
    gap: 0.55rem;
  }
  .rules li {
    display: flex;
    gap: 0.6rem;
  }
  .ico {
    flex: none;
    width: 1.6rem;
    text-align: center;
  }
  .warn,
  .danger {
    margin-top: 0.7rem;
    padding: 0.55rem 0.75rem;
    font-size: 0.93rem;
  }
  .cta {
    display: block;
    margin-top: 0.9rem;
    padding: 0.7rem;
    border-radius: 14px;
    background: var(--primary);
    color: var(--on-primary);
    text-align: center;
    text-decoration: none;
    font-weight: 800;
  }
  .avoid {
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    padding: 1.1rem;
  }
  .avoid ul {
    margin: 0;
    padding-left: 1.1em;
    color: var(--muted);
    font-size: 0.9rem;
    line-height: 1.4;
  }
  .avoid li {
    margin-bottom: 0.25rem;
  }
</style>
