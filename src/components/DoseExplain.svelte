<script lang="ts">
  import { doseRange, formatNumber } from '../lib/domain/dose.ts';
  import type { Product, Substance } from '../lib/domain/types.ts';
  import { SUBSTANCE_GENITIVE, amountLabel, mgOf, mgRangeLabel, strengthLabel } from '../lib/format.ts';

  interface Props {
    product: Product;
    substance: Substance;
    weight: number;
    /** Doporučené množství přípravku (ml nebo kusy) a nejmenší možné množství. */
    amount: number;
    minAmount: number;
    /** Nejvýše za 24 hodin (ml nebo kusy). */
    daily: number;
    /** Úsporná podoba pro rozvržení na jednu obrazovku. */
    compact?: boolean;
  }
  let { product, substance, weight, amount, minAmount, daily, compact = false }: Props = $props();

  const mg = (value: number) => `${formatNumber(value)} mg`;

  const range = $derived(doseRange(substance, weight));
  const perKg = $derived(substance.doseMgPerKg);
  const rawMin = $derived(perKg.min * weight);
  const rawMax = $derived(perKg.max * weight);
  const rawDaily = $derived(substance.maxDailyMgPerKg * weight);
  const dailyCapped = $derived(rawDaily > range.maxDailyMg);
  const givenMg = $derived(mgOf(product, amount));
  const of = $derived(SUBSTANCE_GENITIVE[substance.id]);
  const kg = $derived(`${formatNumber(weight)} kg`);

  // Přepočet na sirup: přesný výsledek dělení a to, co jde odměřit.
  const mgPerMl = $derived(product.strength.kind === 'perMl' ? product.strength.mgPerMl : 0);
  const exactMl = $derived(mgPerMl ? range.maxMg / mgPerMl : 0);
  const exactMinMl = $derived(mgPerMl ? range.minMg / mgPerMl : 0);
  const minRounded = $derived(Math.abs(exactMinMl - minAmount) > 0.005);
  const rounded = $derived(mgPerMl > 0 && Math.abs(exactMl - amount) > 0.005);

  // Pruh: celá šířka je 130 % horní hranice, zelené pásmo je doporučené rozmezí.
  const scale = $derived(range.maxMg * 1.3);
  const pct = (value: number) => Math.min(100, Math.max(0, (value / scale) * 100));
</script>

<section class="explain" class:compact aria-label="Jak jsme dávku spočítali">
  <h3>Jak jsme dávku spočítali</h3>

  <ol>
    <li>
      <p class="what">Kolik léčivé látky na kilogram</p>
      <p>
        Dávka {of} se počítá podle váhy dítěte, ne podle věku:
        <strong>{formatNumber(perKg.min)}–{formatNumber(perKg.max)} mg na každý kilogram</strong>.
      </p>
    </li>

    <li>
      <p class="what">Kolik je to pro {kg}</p>
      <div class="eqs">
        <p class="eq">
          <em>nejméně</em>
          <span>{kg} × {formatNumber(perKg.min)} mg</span><span>=</span><strong>{mg(rawMin)}</strong>
        </p>
        <p class="eq">
          <em>nejvíce</em>
          <span>{kg} × {formatNumber(perKg.max)} mg</span><span>=</span><strong>{mg(rawMax)}</strong>
        </p>
      </div>
      {#if range.capped}
        <p class="note">
          Jedna dávka ale při této váze nesmí přesáhnout <strong>{mg(range.maxSingleMg)}</strong>,
          proto počítáme s {mgRangeLabel(range.minMg, range.maxMg)}.
        </p>
      {/if}

      <div class="bar" aria-hidden="true">
        <div class="pin">
          <span style:left="{pct(givenMg)}%">podáte {mg(givenMg)}</span>
        </div>
        <div class="track">
          <div
            class="zone"
            style:left="{pct(range.minMg)}%"
            style:width="{pct(range.maxMg) - pct(range.minMg)}%"
          ></div>
          <div class="dot" style:left="{pct(givenMg)}%"></div>
        </div>
        <div class="ticks">
          {#if range.minMg !== range.maxMg}
            <span style:left="{pct(range.minMg)}%">{mg(range.minMg)}</span>
          {/if}
          <span style:left="{pct(range.maxMg)}%">{mg(range.maxMg)}</span>
        </div>
      </div>
      <p class="caption">Zelené pásmo je správná jednotlivá dávka. Tečka je to, co podáte.</p>
    </li>

    <li>
      {#if product.strength.kind === 'perMl'}
        <p class="what">Kolik je to sirupu</p>
        <p>
          {product.name} má v 1 ml <strong>{mg(mgPerMl)}</strong> {of}. Miligramy proto vydělíme
          {formatNumber(mgPerMl)}:
        </p>
        <div class="eqs">
          <p class="eq">
            <span>{mg(range.maxMg)} ÷ {formatNumber(mgPerMl)}</span><span>=</span>
            <strong>{formatNumber(exactMl, 2)} ml</strong>
          </p>
        </div>
        {#if rounded}
          <p class="note">
            Tolik odměřit nejde, proto zaokrouhlujeme dolů na <strong>{amountLabel(product, amount)}</strong>
            ({mg(givenMg)}). Dolů proto, aby dávka nikdy nepřekročila maximum.
          </p>
        {/if}
        {#if minAmount !== amount}
          <p class="note">
            Nejmenší dávka se počítá stejně: {mg(range.minMg)} ÷ {formatNumber(mgPerMl)} =
            {formatNumber(exactMinMl, 2)} ml{#if minRounded}, po zaokrouhlení nahoru
              <strong>{amountLabel(product, minAmount)}</strong>{/if}.
          </p>
        {/if}
      {:else}
        <p class="what">Kolik je to kusů</p>
        <p>
          {product.name}: 1 {product.form === 'suppository' ? 'čípek' : 'tableta'} obsahuje
          <strong>{mg(product.strength.mgPerUnit)}</strong> {of}.
        </p>
        <div class="eqs">
          <p class="eq">
            <span>{amountLabel(product, amount)} × {mg(product.strength.mgPerUnit)}</span><span>=</span>
            <strong>{mg(givenMg)}</strong>
          </p>
        </div>
        <p class="note">
          To je {formatNumber(givenMg / weight)} mg na kilogram, tedy v doporučeném rozmezí. Větší
          množství by se do něj už nevešlo.
        </p>
      {/if}
    </li>

    <li>
      <p class="what">Kolik nejvýše za 24 hodin</p>
      <div class="eqs">
        <p class="eq">
          <span>{kg} × {formatNumber(substance.maxDailyMgPerKg)} mg</span><span>=</span>
          <strong>{mg(rawDaily)}</strong>
        </p>
      </div>
      <p class="note">
        {#if dailyCapped}
          Při této váze ale platí strop <strong>{mg(range.maxDailyMg)}</strong> za 24 hodin.
        {/if}
        Zároveň nejvýše {substance.maxDosesPerDay} dávky za 24 hodin. U tohoto léku je to dohromady
        nejvýše <strong>{amountLabel(product, daily)}</strong>.
      </p>
    </li>
  </ol>

  <p class="src">
    Zdroj:
    {#if product.sources[0]}
      <a href={product.sources[0].url} target="_blank" rel="noopener">{product.sources[0].label}</a>,
    {/if}
    <a href="/davkovani/prehled/">všechny hodnoty a zdroje</a>
    · síla léku {strengthLabel(product)}
  </p>
</section>

<style>
  .explain {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
  }
  h3 {
    margin: 0 0 14px;
  }
  ol {
    list-style: none;
    counter-reset: krok;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 18px;
  }
  li {
    counter-increment: krok;
    position: relative;
    padding-left: 38px;
  }
  li::before {
    content: counter(krok);
    position: absolute;
    left: 0;
    top: 0;
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 2px solid var(--primary-soft);
    color: var(--primary);
    font-weight: 800;
    font-size: 0.9rem;
  }
  /* Tenká svislá linka spojuje kroky, aby bylo vidět, že na sebe navazují. */
  li:not(:last-child)::after {
    content: '';
    position: absolute;
    left: 14px;
    top: 34px;
    bottom: -14px;
    width: 2px;
    background: var(--primary-soft);
  }
  p {
    margin: 0;
  }
  .what {
    font-weight: 800;
    line-height: 30px;
    margin-bottom: 2px;
  }
  .eqs {
    margin-top: 8px;
    padding: 10px 14px;
    background: var(--bg);
    border-radius: 14px;
    display: grid;
    gap: 4px;
  }
  .eq {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 8px;
    font-size: 1.1rem;
    font-variant-numeric: tabular-nums;
  }
  .eq strong {
    color: var(--primary);
  }
  .eq em {
    flex-basis: 100%;
    font-style: normal;
    font-size: 0.88rem;
    color: var(--muted);
  }
  .note {
    margin-top: 8px;
    color: var(--muted);
    font-size: 0.97rem;
  }
  .note strong {
    color: var(--text);
  }
  .bar {
    margin-top: 14px;
  }
  .pin,
  .ticks {
    position: relative;
    height: 1.5em;
    font-size: 0.88rem;
    font-weight: 700;
  }
  .pin span,
  .ticks span {
    position: absolute;
    transform: translateX(-50%);
    white-space: nowrap;
  }
  .pin {
    color: var(--primary);
  }
  .ticks {
    color: var(--muted);
    font-weight: 600;
  }
  .track {
    position: relative;
    height: 14px;
    border-radius: 7px;
    background: var(--surface-2);
  }
  .zone {
    position: absolute;
    top: 0;
    bottom: 0;
    min-width: 8px;
    border-radius: 7px;
    background: var(--ok);
    opacity: 0.55;
  }
  .dot {
    position: absolute;
    top: 50%;
    width: 20px;
    height: 20px;
    margin: -10px 0 0 -10px;
    border-radius: 50%;
    background: var(--primary);
    border: 3px solid var(--surface);
  }
  .caption {
    margin-top: 4px;
    color: var(--muted);
    font-size: 0.88rem;
  }
  .src {
    margin-top: 16px;
    color: var(--muted);
    font-size: 0.88rem;
  }
  /* Úsporná podoba: bez horní linky, těsnější kroky, popisek rovnice na stejném řádku. */
  .compact {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }
  .compact h3 {
    margin-bottom: 0.6rem;
  }
  .compact ol {
    gap: 0.45rem;
  }
  .compact li:not(:last-child)::after {
    bottom: -0.5rem;
  }
  .compact .eqs {
    margin-top: 0.3rem;
    padding: 0.35rem 0.75rem;
    gap: 0;
  }
  .compact .eq {
    font-size: 1rem;
  }
  .compact .eq em {
    flex-basis: 4.2em;
    order: 0;
  }
  .compact .note {
    margin-top: 0.3rem;
    font-size: 0.9rem;
    line-height: 1.4;
  }
  .compact .bar {
    margin-top: 0.4rem;
  }
  .compact .caption {
    display: none;
  }
  .compact .src {
    margin-top: 0.4rem;
    font-size: 0.82rem;
  }
</style>
