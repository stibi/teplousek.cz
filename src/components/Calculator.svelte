<script lang="ts">
  import { onMount } from 'svelte';
  import { PRODUCTS, productById, substanceById } from '../lib/domain/data.ts';
  import { doseRange, eligibility, formatAge, formatNumber, productDose } from '../lib/domain/dose.ts';
  import type { ProductForm } from '../lib/domain/types.ts';
  import {
    FORM_PLURAL,
    amountLabel,
    dailyAmount,
    mgOf,
    parseDecimal,
    strengthLabel,
  } from '../lib/format.ts';
  import {
    addChild,
    ageInMonths,
    confirmWeight,
    isWeightStale,
    localStore,
    updateChild,
    type Child,
    type DiaryState,
  } from '../lib/diary/store.ts';
  import { track } from '../lib/telemetry/track.ts';
  import DoseExplain from './DoseExplain.svelte';
  import ProductArt from './ProductArt.svelte';

  const FORMS: ProductForm[] = ['suspension', 'suppository', 'tablet'];
  const STORAGE_KEY = 'teplousek.kalkulacka.v1';

  let form = $state<ProductForm>('suspension');
  let productId = $state('');
  let weightText = $state('');
  /** Děti uložené v deníku („moje děti“) a to, které je právě vybrané. */
  let children = $state<Child[]>([]);
  let childId = $state('');

  // Poslední volbu si pamatujeme – ve čtyři ráno nikdo nechce vybírat lék znovu.
  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      const product = productById(saved?.productId ?? '');
      if (product) {
        productId = product.id;
        form = product.form;
      }
      if (typeof saved?.weight === 'string') weightText = saved.weight;
      children = localStore.load().children;
      if (typeof saved?.childId === 'string' && children.some((c) => c.id === saved.childId)) {
        childId = saved.childId;
      }
    } catch {
      // bez uložené volby se nic neděje
    }
  });
  $effect(() => {
    const snapshot = JSON.stringify({ productId, weight: weightText, childId });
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

  const child = $derived(children.find((c) => c.id === childId));
  const ageMonths = $derived(child?.birthDate ? ageInMonths(child.birthDate, Date.now()) : undefined);
  /** Váha v poli se liší od uložené váhy vybraného dítěte. */
  const weightChanged = $derived(!!child && weightValid && Math.abs(weight - child.weightKg) > 1e-9);

  /** Změna dětí jde rovnou do úložiště deníku, aby je deník i kalkulačka viděly stejně. */
  function updateChildren(change: (state: DiaryState) => void) {
    const state = localStore.load();
    change(state);
    localStore.save(state);
    children = state.children;
  }

  function pickChild(c: Child) {
    childId = c.id;
    weightText = formatNumber(c.weightKg);
  }

  function saveWeight() {
    if (!child || !weightValid) return;
    const { id, name, birthDate } = child;
    updateChildren((s) => updateChild(s, id, { name, weightKg: weight, birthDate }, Date.now()));
  }

  let newChildName = $state<string | null>(null);

  function saveNewChild(event: SubmitEvent) {
    event.preventDefault();
    const name = newChildName?.trim();
    if (!name || !weightValid) return;
    let id = '';
    updateChildren((s) => (id = addChild(s, { name, weightKg: weight }, Date.now()).id));
    childId = id;
    newChildName = null;
  }

  const result = $derived.by(() => {
    if (!product || !substance || !weightValid) return undefined;
    const check = eligibility(substance, product, weight, ageMonths);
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
      // Nejvýše tolik, kolik dá plný počet dávek, a nikdy nad denní maximum v mg.
      daily: Math.min(dailyAmount(product, range.maxDailyMg), substance.maxDosesPerDay * amount),
      maxDailyMg: range.maxDailyMg,
    };
  });

  // Které léky a výsledky se používají (src/lib/telemetry/events.ts); každý jen jednou.
  const reported = new Set<string>();
  $effect(() => {
    if (!result || !productId) return;
    const key = `${productId}:${result.kind}`;
    if (reported.has(key)) return;
    reported.add(key);
    track('calc_result', { product: productId, result: result.kind });
  });

  function choose(id: string) {
    productId = id;
    track('calc_product', { product: id });
    requestAnimationFrame(() =>
      document.getElementById('krok-vaha')?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    );
  }

  function step(delta: number) {
    const base = Number.isFinite(weight) && weightText.trim() !== '' ? weight : 10 - delta;
    const next = Math.min(150, Math.max(2, Math.round((base + delta) * 2) / 2));
    weightText = formatNumber(next);
  }
</script>

<section class="calc">
  <div class="step card">
    <h2><span class="num">1</span> Jaký lék máte doma?</h2>

    {#if product}
      <div class="chosen">
        <ProductArt {product} size={96} />
        <div>
          <strong>{product.name}</strong>
          <span class="muted">{substanceById(product.substance).name.toLowerCase()} {strengthLabel(product)}</span>
          <button type="button" class="link" onclick={() => (productId = '')}>Vybrat jiný lék</button>
        </div>
      </div>
    {:else}
      <div class="forms" role="tablist" aria-label="Forma léku">
        {#each FORMS as f}
          <button type="button" role="tab" aria-selected={form === f} class:active={form === f} onclick={() => (form = f)}>
            {FORM_PLURAL[f]}
          </button>
        {/each}
      </div>
      <div class="tiles">
        {#each PRODUCTS.filter((p) => p.form === form) as p}
          <button type="button" class="tile" onclick={() => choose(p.id)}>
            <ProductArt product={p} size={88} />
            <span>
              <strong>{p.name}</strong>
              <span class="muted">{strengthLabel(p)}</span>
            </span>
          </button>
        {/each}
      </div>
      <p class="muted hint">Sílu léku (mg/ml nebo mg) najdete na krabičce.</p>
    {/if}
  </div>

  <div class="step card" id="krok-vaha" class:dim={!product}>
    <h2><span class="num">2</span> Kolik dítě váží?</h2>
    {#if children.length > 0}
      <div class="kids" aria-label="Moje děti">
        {#each children as c (c.id)}
          <button type="button" class="kid" class:active={c.id === childId} aria-pressed={c.id === childId} onclick={() => pickChild(c)}>
            <strong>{c.name}</strong>
            <span>{formatNumber(c.weightKg)} kg</span>
          </button>
        {/each}
      </div>
    {/if}
    <div class="weight">
      <button type="button" class="round" onclick={() => step(-0.5)} aria-label="Ubrat půl kila">−</button>
      <label class="weight-field">
        <span class="sr">Hmotnost dítěte v kilogramech</span>
        <input id="vaha" type="text" inputmode="decimal" placeholder="0" bind:value={weightText} autocomplete="off" />
        <span class="unit">kg</span>
      </label>
      <button type="button" class="round" onclick={() => step(0.5)} aria-label="Přidat půl kila">+</button>
    </div>
    {#if weightText.trim() !== '' && !weightValid}
      <p class="warn">Zadejte hmotnost v kilogramech, například 12,5.</p>
    {:else if child && weightChanged}
      <p class="kid-note">
        <span>{child.name} teď váží {formatNumber(weight)} kg?</span>
        <button type="button" class="link" onclick={saveWeight}>Uložit novou váhu</button>
      </p>
    {:else if child && isWeightStale(child, Date.now())}
      <p class="kid-note">
        <span>Platí ještě váha {formatNumber(child.weightKg)} kg?</span>
        <button type="button" class="link" onclick={() => updateChildren((s) => confirmWeight(s, child.id, Date.now()))}>Ano</button>
        <button type="button" class="link" onclick={() => document.getElementById('vaha')?.focus()}>Změnit</button>
      </p>
    {:else if children.length === 0 && weightValid}
      {#if newChildName === null}
        <p class="center">
          <button type="button" class="link" onclick={() => (newChildName = '')}>Zapamatovat si dítě s touto váhou</button>
        </p>
      {:else}
        <form class="new-kid" onsubmit={saveNewChild}>
          <label>
            Jméno dítěte
            <input type="text" bind:value={newChildName} autocomplete="off" />
          </label>
          <div class="new-kid-actions">
            <button type="submit" class="primary">Uložit</button>
            <button type="button" onclick={() => (newChildName = null)}>Zrušit</button>
          </div>
          <p class="muted small-note">Datum narození můžete doplnit v deníku.</p>
        </form>
      {/if}
    {/if}
  </div>

  <div class="step card result" aria-live="polite">
    <h2><span class="num">3</span> Správná dávka</h2>

    {#if !product || !substance}
      <p class="muted placeholder">Vyberte lék a zadejte váhu. Dávku hned uvidíte tady.</p>
    {:else if !result}
      <p class="muted placeholder">Ještě zadejte, kolik dítě váží.</p>
    {:else if result.kind === 'blocked'}
      <p class="danger">
        <strong>{product.name} není pro dítě s váhou {formatNumber(weight)} kg určen.</strong>
        {result.problems.join(' ')} Zkuste jiný lék, nebo se poraďte s lékařem či lékárníkem.
      </p>
    {:else if result.kind === 'unsuitable'}
      <p class="warn">
        <strong>Tímto lékem nejde správnou dávku pro {formatNumber(weight)} kg odměřit.</strong>
        {#if result.reason === 'too-strong'}
          Je příliš silný.
        {:else if result.reason === 'too-weak'}
          Je příliš slabý.
        {/if}
        Vyberte prosím jiný lék nebo jinou sílu.
      </p>
    {:else}
      <div class="dose">
        <ProductArt {product} size={112} />
        <div>
          <p class="dose-label">Podejte</p>
          <p class="dose-value">{amountLabel(product, result.amount)}</p>
          <p class="muted">
            {product.name} · {formatNumber(result.mg, 0)} mg
            {#if result.minAmount !== result.amount}
              <br />Stačí i méně, nejméně {amountLabel(product, result.minAmount)}.
            {/if}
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
            <span>Lahvičku před podáním protřepejte. Odměřte stříkačkou nebo odměrkou z balení, ne lžičkou.</span>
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
          <strong>Pozor na sílu.</strong> Tento sirup je dvakrát silnější než běžný dětský sirup
          s ibuprofenem. Zkontrolujte, že na krabičce je opravdu {strengthLabel(product)}.
        </p>
      {/if}
      {#if product.minAgeMonths}
        <p class="warn">Tento lék je určen dětem od {formatAge(product.minAgeMonths)}.</p>
      {/if}
      {#if weight < 8}
        <p class="danger">
          <strong>Je dítěti méně než 3 měsíce?</strong> Pak lék nepodávejte a s horečkou jeďte
          hned k lékaři.
        </p>
      {/if}

      <DoseExplain {product} {substance} {weight} amount={result.amount} minAmount={result.minAmount} daily={result.daily} />

      <div class="avoid">
        <h3>{substance.name} nepodávejte, když</h3>
        <ul>
          {#each substance.warnings as w}<li>{w}</li>{/each}
        </ul>
      </div>

      <a class="cta" href={`/denik/?lek=${product.id}${child && !weightChanged ? `&dite=${child.id}` : ''}`}>Zapsat dávku do deníku</a>
      <p class="muted center">Deník pohlídá, kdy můžete dát další.</p>
    {/if}
  </div>
</section>

<style>
  .step h2 {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 0 16px;
    font-size: 1.3rem;
  }
  .num {
    display: inline-grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: var(--primary-soft);
    color: var(--primary);
    font-size: 1.05rem;
    flex: none;
  }
  .dim {
    opacity: 0.6;
  }
  .forms {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    background: var(--surface-2);
    border-radius: 16px;
    padding: 5px;
  }
  .forms button {
    background: none;
    min-height: 48px;
    padding: 8px;
    border-radius: 12px;
    color: var(--muted);
  }
  .forms button.active {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px;
    margin-top: 14px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 14px 8px;
    background: var(--bg);
    border: 2px solid transparent;
    border-radius: 18px;
    text-align: center;
    line-height: 1.25;
  }
  .tile:hover {
    border-color: var(--primary);
  }
  .tile strong {
    display: block;
  }
  .tile .muted {
    font-size: 0.9rem;
    font-weight: 600;
  }
  .hint {
    margin: 14px 0 0;
    font-size: 0.92rem;
  }
  .chosen {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .chosen strong {
    display: block;
    font-size: 1.25rem;
  }
  .chosen .muted {
    display: block;
    margin-bottom: 4px;
  }
  .kids {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: -4px 0 16px;
  }
  .kid {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-height: 56px;
    padding: 8px 18px;
    border-radius: 16px;
    background: var(--bg);
    border: 2px solid transparent;
    line-height: 1.2;
  }
  .kid span {
    color: var(--muted);
    font-size: 0.92rem;
    font-weight: 600;
  }
  .kid.active {
    background: var(--primary-soft);
    border-color: var(--primary);
  }
  .kid.active strong {
    color: var(--primary);
  }
  .kid-note {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 4px 14px;
    margin: 14px 0 0;
    padding: 8px 14px;
    border-radius: 14px;
    background: var(--warn-soft);
  }
  .kid-note button {
    min-height: 40px;
    font-weight: 700;
  }
  .new-kid {
    margin-top: 16px;
  }
  .new-kid-actions {
    display: flex;
    gap: 10px;
    margin-top: 10px;
  }
  .small-note {
    margin: 8px 0 0;
    font-size: 0.9rem;
  }
  .weight {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
  .round {
    width: 64px;
    height: 64px;
    min-height: 0;
    padding: 0;
    border-radius: 50%;
    font-size: 2rem;
    line-height: 1;
    flex: none;
  }
  .weight-field {
    position: relative;
    margin: 0;
    flex: 1;
    max-width: 220px;
  }
  .weight-field input {
    margin: 0;
    height: 80px;
    font-size: 2.6rem;
    font-weight: 800;
    text-align: center;
    padding: 0 48px 0 16px;
    border-radius: 20px;
  }
  .unit {
    position: absolute;
    right: 16px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--muted);
    font-size: 1.2rem;
    pointer-events: none;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .placeholder {
    margin: 0;
    font-size: 1.05rem;
  }
  .dose {
    display: flex;
    align-items: center;
    gap: 16px;
    background: var(--primary-soft);
    border-radius: 20px;
    padding: 18px;
  }
  .dose p {
    margin: 0;
  }
  .dose-label {
    font-weight: 700;
    color: var(--primary);
  }
  .dose-value {
    font-size: clamp(2.4rem, 11vw, 3.4rem);
    font-weight: 800;
    line-height: 1.05;
    margin: 2px 0 6px !important;
  }
  .rules {
    list-style: none;
    padding: 0;
    margin: 18px 0 0;
    display: grid;
    gap: 12px;
  }
  .rules li {
    display: flex;
    gap: 12px;
    font-size: 1.05rem;
  }
  .ico {
    flex: none;
    width: 28px;
    text-align: center;
  }
  .avoid {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
  }
  .avoid ul {
    margin: 0;
    padding-left: 1.2em;
    color: var(--muted);
    font-size: 0.97rem;
  }
  .avoid li {
    margin-bottom: 4px;
  }
  .cta {
    display: block;
    margin-top: 20px;
    padding: 16px;
    border-radius: 16px;
    background: var(--primary);
    color: var(--on-primary);
    text-align: center;
    text-decoration: none;
    font-weight: 800;
    font-size: 1.1rem;
  }
  .center {
    text-align: center;
    margin: 8px 0 0;
    font-size: 0.92rem;
  }
</style>
