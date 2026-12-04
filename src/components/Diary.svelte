<script lang="ts">
  import { onMount } from 'svelte';
  import { PRODUCTS, RULES, SUBSTANCES, productById, substanceById } from '../lib/domain/data.ts';
  import { doseRange, formatNumber, productDose } from '../lib/domain/dose.ts';
  import { nextDose, nextDoses, reasonText } from '../lib/domain/schedule.ts';
  import type { DoseEvent } from '../lib/domain/types.ts';
  import {
    emptyState,
    localStore,
    newId,
    parseState,
    type DiaryState,
    type Entry,
    type Patient,
  } from '../lib/diary/store.ts';
  import {
    amountLabel,
    doseLabel,
    formatDay,
    formatDuration,
    formatTime,
    mgOf,
    parseDecimal,
    strengthLabel,
    toLocalInput,
    unitLabel,
  } from '../lib/format.ts';

  const store = localStore;
  const EMPTY_ROWS = 3;

  let diary = $state<DiaryState>(emptyState());
  let loaded = $state(false);
  let now = $state(Date.now());

  onMount(() => {
    diary = store.load();
    loaded = true;
    if (diary.patients.length === 0) patientForm = { name: '', weight: '' };
    // Odkaz z kalkulačky (/denik/?lek=…) předvybere lék.
    const wanted = new URLSearchParams(location.search).get('lek');
    if (wanted && productById(wanted)) {
      form.productId = wanted;
      prefillAmount();
    }
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (loaded) store.save($state.snapshot(diary) as DiaryState);
  });

  const patient = $derived(diary.patients.find((p) => p.id === diary.activePatientId));
  /** Řádky listu od nejstaršího, jako v tabulce – nové přibývají dole. */
  const entries = $derived(
    patient
      ? diary.entries.filter((e) => e.patientId === patient.id).sort((a, b) => a.at - b.at)
      : [],
  );
  const doseEvents = (list: Entry[]): DoseEvent[] =>
    list.flatMap((e) => (e.dose ? [{ at: e.at, substance: e.dose.substance, mg: e.dose.mg }] : []));

  const advice = $derived(
    patient ? nextDoses(SUBSTANCES, doseEvents(entries), patient.weightKg, RULES, now) : [],
  );
  const lastTemperature = $derived(
    [...entries].reverse().find((e) => e.temperatureC !== undefined && e.at <= now),
  );
  /** Naposledy použité přípravky tohoto dítěte – nabízíme je jako rychlou volbu. */
  const recentProducts = $derived.by(() => {
    const ids: string[] = [];
    for (const e of [...entries].reverse()) {
      if (e.dose && !ids.includes(e.dose.productId) && productById(e.dose.productId)) {
        ids.push(e.dose.productId);
      }
    }
    return ids.slice(0, 3).map((id) => productById(id)!);
  });

  const rows = $derived.by(() => {
    const out: ({ type: 'day'; label: string } | { type: 'entry'; entry: Entry; index: number })[] = [];
    let day = '';
    entries.forEach((entry, i) => {
      const label = formatDay(entry.at);
      if (label !== day) {
        out.push({ type: 'day', label });
        day = label;
      }
      out.push({ type: 'entry', entry, index: i + 1 });
    });
    return out;
  });

  // --- Listy (děti) ---------------------------------------------------------

  let patientForm = $state<{ id?: string; name: string; weight: string } | null>(null);
  let patientError = $state('');

  function editPatient(p?: Patient) {
    patientError = '';
    patientForm = p ? { id: p.id, name: p.name, weight: formatNumber(p.weightKg) } : { name: '', weight: '' };
  }

  function selectPatient(p: Patient) {
    if (p.id === diary.activePatientId) return editPatient(p);
    diary.activePatientId = p.id;
    patientForm = null;
    form = blankEntry();
  }

  function savePatient(event: SubmitEvent) {
    event.preventDefault();
    if (!patientForm) return;
    const name = patientForm.name.trim();
    const weightKg = parseDecimal(patientForm.weight);
    if (!name) return void (patientError = 'Napište prosím jméno dítěte.');
    if (!Number.isFinite(weightKg) || weightKg < 2 || weightKg > 150) {
      return void (patientError = 'Napište prosím váhu v kilogramech, například 12,5.');
    }
    if (patientForm.id) {
      const existing = diary.patients.find((p) => p.id === patientForm!.id);
      if (existing) Object.assign(existing, { name, weightKg });
    } else {
      const id = newId();
      diary.patients.push({ id, name, weightKg });
      diary.activePatientId = id;
    }
    patientForm = null;
    prefillAmount();
  }

  function deletePatient(p: Patient) {
    if (!confirm(`Opravdu smazat list „${p.name}“ se všemi záznamy?`)) return;
    diary.entries = diary.entries.filter((e) => e.patientId !== p.id);
    diary.patients = diary.patients.filter((x) => x.id !== p.id);
    diary.activePatientId = diary.patients[0]?.id;
    patientForm = diary.patients.length === 0 ? { name: '', weight: '' } : null;
  }

  // --- Nový řádek -----------------------------------------------------------

  interface EntryForm {
    id?: string;
    /** Prázdné = „teď“ v okamžiku zápisu. */
    at: string;
    temperature: string;
    productId: string;
    amount: string;
    note: string;
  }
  const blankEntry = (): EntryForm => ({ at: '', temperature: '', productId: '', amount: '', note: '' });

  let form = $state<EntryForm>(blankEntry());
  let formError = $state('');

  const formProduct = $derived(form.productId ? productById(form.productId) : undefined);
  const formSubstance = $derived(formProduct ? substanceById(formProduct.substance) : undefined);
  const formAmount = $derived(parseDecimal(form.amount));
  const formMg = $derived(
    formProduct && Number.isFinite(formAmount) && formAmount > 0 ? mgOf(formProduct, formAmount) : undefined,
  );
  const formAt = $derived(form.at === '' ? now : new Date(form.at).getTime());
  const formRecommended = $derived(
    patient && formProduct && formSubstance ? productDose(formProduct, formSubstance, patient.weightKg) : undefined,
  );

  /** Upozornění k zapisované dávce. Zápis neblokují – deník zaznamenává, co se stalo. */
  const formWarnings = $derived.by(() => {
    const warnings: string[] = [];
    if (!patient || !formProduct || !formSubstance || formMg === undefined) return warnings;
    const range = doseRange(formSubstance, patient.weightKg);
    if (formMg > range.maxMg + 0.01) {
      warnings.push(
        `To je víc než doporučená dávka pro ${formatNumber(patient.weightKg)} kg (nejvýše ${formatNumber(range.maxMg, 0)} mg).`,
      );
    }
    if (Number.isFinite(formAt)) {
      const others = entries.filter((e) => e.id !== form.id);
      const check = nextDose(formSubstance, doseEvents(others), patient.weightKg, RULES, formAt);
      if (!check.availableNow) {
        warnings.push(
          `Na ${formSubstance.name.toLowerCase()} je ještě brzy. Další dávka je možná v ${formatTime(check.availableAt)} (${check.blockedBy.map(reasonText).join(', ')}).`,
        );
      } else if (formMg > check.remainingDailyMg + 0.01) {
        warnings.push(
          `Touto dávkou by dítě dostalo víc, než je maximum za 24 hodin (zbývá ${formatNumber(check.remainingDailyMg, 0)} mg).`,
        );
      }
    }
    return warnings;
  });

  function prefillAmount() {
    const dose = formRecommended;
    if (!dose || dose.kind === 'unsuitable') form.amount = '';
    else form.amount = formatNumber(dose.kind === 'liquid' ? dose.maxMl : dose.units, 2);
  }

  function pickProduct(id: string) {
    form.productId = id;
    prefillAmount();
  }

  function saveEntry(event: SubmitEvent) {
    event.preventDefault();
    if (!patient) return;
    formError = '';
    const at = form.at === '' ? Date.now() : new Date(form.at).getTime();
    if (!Number.isFinite(at)) return void (formError = 'Zkontrolujte prosím čas.');

    let temperatureC: number | undefined;
    if (form.temperature.trim() !== '') {
      temperatureC = parseDecimal(form.temperature);
      if (!Number.isFinite(temperatureC) || temperatureC < 30 || temperatureC > 45) {
        return void (formError = 'Teplotu napište ve stupních, například 38,5.');
      }
    }

    let dose: Entry['dose'];
    if (formProduct) {
      if (formMg === undefined) return void (formError = 'Napište prosím, kolik léku jste podali.');
      dose = { substance: formProduct.substance, productId: formProduct.id, amount: formAmount, mg: formMg };
    }

    const note = form.note.trim() || undefined;
    if (temperatureC === undefined && !dose && !note) {
      return void (formError = 'Vyplňte teplotu nebo lék.');
    }

    const entry: Entry = { id: form.id ?? newId(), patientId: patient.id, at, temperatureC, dose, note };
    const index = diary.entries.findIndex((e) => e.id === entry.id);
    if (index >= 0) diary.entries[index] = entry;
    else diary.entries.push(entry);
    form = blankEntry();
    now = Date.now();
  }

  function editEntry(e: Entry) {
    formError = '';
    form = {
      id: e.id,
      at: toLocalInput(e.at),
      temperature: e.temperatureC === undefined ? '' : formatNumber(e.temperatureC),
      productId: e.dose?.productId ?? '',
      amount: e.dose ? formatNumber(e.dose.amount, 2) : '',
      note: e.note ?? '',
    };
    document.getElementById('zaznam')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function deleteEntry() {
    if (!form.id || !confirm('Smazat tento řádek?')) return;
    diary.entries = diary.entries.filter((x) => x.id !== form.id);
    form = blankEntry();
  }

  function temperatureClass(t: number): string {
    return t >= RULES.highFeverC ? 'temp-high' : t >= RULES.feverThresholdC ? 'temp-fever' : '';
  }

  // --- Záloha ---------------------------------------------------------------

  let importError = $state('');

  function exportData() {
    const blob = new Blob([JSON.stringify($state.snapshot(diary), null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `teplousek-denik-${toLocalInput(Date.now()).slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function importData(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    importError = '';
    try {
      const next = parseState(JSON.parse(await file.text()));
      if (diary.patients.length > 0 && !confirm('Obnovení nahradí všechny záznamy v tomto prohlížeči. Pokračovat?')) {
        return;
      }
      diary = next;
      patientForm = null;
    } catch (error) {
      importError = error instanceof Error ? error.message : 'Soubor se nepodařilo načíst.';
    }
  }
</script>

{#if !loaded}
  <p class="muted">Otevírám deník…</p>
{:else}
  {#if patientForm}
    <form class="card patient-form no-print" onsubmit={savePatient}>
      {#if diary.patients.length === 0}
        <h2>Pro koho deník povedeme?</h2>
        <p class="muted">Každé dítě má svůj list. Podle váhy deník hlídá správné dávky.</p>
      {:else}
        <h2>{patientForm.id ? 'Upravit list' : 'Nový list'}</h2>
      {/if}
      <label>
        Jméno dítěte
        <input type="text" bind:value={patientForm.name} autocomplete="off" />
      </label>
      <label>
        Váha (kg)
        <input type="text" inputmode="decimal" placeholder="12,5" bind:value={patientForm.weight} autocomplete="off" />
      </label>
      {#if patientError}<p class="warn">{patientError}</p>{/if}
      <div class="actions">
        <button type="submit" class="primary">{patientForm.id ? 'Uložit' : 'Založit list'}</button>
        {#if diary.patients.length > 0}
          <button type="button" onclick={() => (patientForm = null)}>Zrušit</button>
        {/if}
        {#if patientForm.id && patient}
          <button type="button" class="link danger-link" onclick={() => deletePatient(patient)}>Smazat list</button>
        {/if}
      </div>
    </form>
  {/if}

  {#if patient}
    <div class="sheet-title">
      <h1>{patient.name}</h1>
      <span class="muted">{formatNumber(patient.weightKg)} kg</span>
      <button type="button" class="link no-print" onclick={() => editPatient(patient)}>upravit</button>
    </div>

    <div class="sheet-wrap">
      <table class="sheet">
        <thead>
          <tr>
            <th class="gutter"></th>
            <th>Čas</th>
            <th>Teplota</th>
            <th>Lék</th>
            <th>Dávka</th>
            <th class="col-note">Poznámka</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row}
            {#if row.type === 'day'}
              <tr class="day">
                <td class="gutter"></td>
                <td colspan="5">{row.label}</td>
              </tr>
            {:else}
              {@const e = row.entry}
              {@const product = e.dose ? productById(e.dose.productId) : undefined}
              <tr
                class="entry"
                class:editing={form.id === e.id}
                tabindex="0"
                role="button"
                aria-label={`Upravit záznam z ${formatTime(e.at)}`}
                onclick={() => editEntry(e)}
                onkeydown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), editEntry(e))}
              >
                <td class="gutter">{row.index}</td>
                <td class="nowrap">{formatTime(e.at)}</td>
                <td class={['nowrap', e.temperatureC === undefined ? '' : temperatureClass(e.temperatureC)]}>
                  {e.temperatureC === undefined ? '' : `${formatNumber(e.temperatureC)} °C`}
                </td>
                <td>
                  {#if e.dose}{product?.name ?? substanceById(e.dose.substance).name}{/if}
                  {#if e.note}<span class="note-inline">{e.note}</span>{/if}
                </td>
                <td class="nowrap">
                  {#if e.dose}
                    {product ? amountLabel(product, e.dose.amount) : `${formatNumber(e.dose.mg, 0)} mg`}
                  {/if}
                </td>
                <td class="col-note">{e.note ?? ''}</td>
              </tr>
            {/if}
          {/each}
          {#each Array(EMPTY_ROWS) as _, i}
            <tr class="blank">
              <td class="gutter">{entries.length + i + 1}</td>
              <td></td><td></td><td></td><td></td><td class="col-note"></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if entries.length > 0}
      <p class="muted tip no-print">Ťuknutím na řádek ho upravíte.</p>
    {/if}

    <form class="card entry-form no-print" id="zaznam" onsubmit={saveEntry}>
      {#if !form.id}
        <div class="advice" aria-live="polite">
          <h2>Co můžete podat teď</h2>
          <ul>
            {#each advice as a}
              {@const substance = substanceById(a.substance)}
              {@const tooLight = patient.weightKg < substance.minWeightKg}
              <li class:ready={a.availableNow && !tooLight}>
                <span class="dot" aria-hidden="true"></span>
                <span>
                  <strong>{substance.name}</strong>
                  {#if tooLight}
                    – jen po poradě s lékařem
                  {:else if a.availableNow}
                    – můžete hned
                  {:else}
                    – až v <strong>{formatTime(a.availableAt)}</strong>
                    <span class="muted">(za {formatDuration(a.availableAt - now)})</span>
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
          {#if lastTemperature?.temperatureC !== undefined && lastTemperature.temperatureC >= RULES.highFeverC}
            <p class="danger">
              Teplota {formatNumber(RULES.highFeverC)} °C a víc je vždy vážná. Zavolejte prosím hned lékaři.
            </p>
          {/if}
        </div>
      {/if}

      <h2>{form.id ? 'Upravit řádek' : 'Přidat řádek'}</h2>

      <label>
        Teplota (°C)
        <input type="text" inputmode="decimal" placeholder="38,5" bind:value={form.temperature} autocomplete="off" />
      </label>

      <label for="lek">Podaný lék</label>
      {#if recentProducts.length > 0 && !form.id}
        <div class="quick">
          {#each recentProducts as p}
            <button type="button" class:active={form.productId === p.id} onclick={() => pickProduct(p.id)}>
              {p.name}
            </button>
          {/each}
        </div>
      {/if}
      <select id="lek" bind:value={form.productId} onchange={prefillAmount}>
        <option value="">žádný, jen měřím teplotu</option>
        {#each SUBSTANCES as s}
          <optgroup label={s.name}>
            {#each PRODUCTS.filter((p) => p.substance === s.id) as p}
              <option value={p.id}>{p.name} ({strengthLabel(p)})</option>
            {/each}
          </optgroup>
        {/each}
      </select>

      {#if formProduct}
        <label>
          Kolik ({unitLabel(formProduct, 2)})
          <input type="text" inputmode="decimal" bind:value={form.amount} autocomplete="off" />
        </label>
        <p class="muted small">
          {#if formRecommended && formRecommended.kind !== 'unsuitable'}
            Správná dávka pro {formatNumber(patient.weightKg)} kg: {doseLabel(formProduct, formRecommended)}.
          {:else if formRecommended}
            Tento lék se pro {formatNumber(patient.weightKg)} kg nehodí.
          {/if}
        </p>
      {/if}

      <label>
        Čas
        {#if form.at === ''}
          <span class="now">
            teď ({formatTime(now)})
            <button type="button" class="link" onclick={() => (form.at = toLocalInput(Date.now()))}>změnit</button>
          </span>
        {:else}
          <input type="datetime-local" bind:value={form.at} />
        {/if}
      </label>

      <label>
        Poznámka <span class="muted">(nepovinné)</span>
        <input type="text" bind:value={form.note} autocomplete="off" />
      </label>

      {#each formWarnings as w}<p class="warn">{w}</p>{/each}
      {#if formError}<p class="danger">{formError}</p>{/if}

      <div class="actions">
        <button type="submit" class="primary grow">{form.id ? 'Uložit změny' : 'Zapsat'}</button>
        {#if form.id}
          <button type="button" onclick={() => (form = blankEntry())}>Zrušit</button>
          <button type="button" class="link danger-link" onclick={deleteEntry}>Smazat řádek</button>
        {/if}
      </div>
    </form>
  {/if}

  <details class="more no-print">
    <summary>Tisk a záloha</summary>
    <div class="actions">
      {#if patient && entries.length > 0}
        <button type="button" onclick={() => window.print()}>Vytisknout pro lékaře</button>
      {/if}
      {#if diary.patients.length > 0}
        <button type="button" onclick={exportData}>Uložit zálohu</button>
      {/if}
      <label class="file">
        Obnovit ze zálohy
        <input type="file" accept="application/json,.json" onchange={importData} />
      </label>
    </div>
    {#if importError}<p class="danger">{importError}</p>{/if}
    <p class="muted small">
      Záznamy zůstávají jen v tomto telefonu nebo počítači, nikam se neposílají. Když smažete data
      prohlížeče, zmizí – proto si je můžete uložit do souboru.
    </p>
  </details>

  {#if diary.patients.length > 0}
    <nav class="tabs no-print" aria-label="Listy">
      <button type="button" class="add" onclick={() => editPatient()} aria-label="Přidat list pro další dítě">+</button>
      {#each diary.patients as p}
        <button type="button" class="tab" class:active={p.id === diary.activePatientId} onclick={() => selectPatient(p)}>
          {p.name}
        </button>
      {/each}
    </nav>
  {/if}
{/if}

<style>
  h2,
  .entry-form h2,
  .patient-form h2 {
    margin: 0 0 8px;
    font-size: 1.2rem;
  }
  .sheet-title {
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin: 12px 0 10px;
  }
  .sheet-title h1 {
    margin: 0;
    font-size: 1.7rem;
  }

  /* --- Tabulka ve stylu tabulkového procesoru --- */
  .sheet-wrap {
    overflow-x: auto;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  .sheet {
    font-size: 1rem;
    font-variant-numeric: tabular-nums;
  }
  .sheet th,
  .sheet td {
    border: 1px solid var(--border);
    padding: 9px 10px;
    vertical-align: middle;
  }
  .sheet tr > :first-child {
    border-left: 0;
  }
  .sheet tr > :last-child {
    border-right: 0;
  }
  .sheet thead th {
    background: var(--surface-2);
    border-top: 0;
    color: var(--muted);
    font-size: 0.85rem;
    text-align: center;
    position: sticky;
    top: 0;
  }
  .sheet tbody tr:last-child td {
    border-bottom: 0;
  }
  .gutter {
    width: 34px;
    padding: 9px 4px !important;
    background: var(--surface-2);
    color: var(--muted);
    font-size: 0.8rem;
    text-align: center;
  }
  .sheet tr.day td {
    background: color-mix(in srgb, var(--primary-soft) 55%, var(--surface));
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 700;
    padding-top: 5px;
    padding-bottom: 5px;
  }
  .sheet tr.day td.gutter {
    background: var(--surface-2);
  }
  .sheet tr.entry {
    cursor: pointer;
  }
  .sheet tr.entry:hover td:not(.gutter),
  .sheet tr.entry:focus-visible td:not(.gutter) {
    background: color-mix(in srgb, var(--primary-soft) 40%, var(--surface));
  }
  .sheet tr.editing td:not(.gutter) {
    background: var(--primary-soft);
    box-shadow: inset 0 2px 0 var(--primary), inset 0 -2px 0 var(--primary);
  }
  .sheet tr.blank td {
    height: 42px;
  }
  .nowrap {
    white-space: nowrap;
  }
  .col-note {
    display: none;
  }
  .note-inline {
    display: block;
    color: var(--muted);
    font-size: 0.88rem;
  }
  @media (min-width: 640px) {
    .col-note {
      display: table-cell;
    }
    .note-inline {
      display: none;
    }
  }
  .tip {
    font-size: 0.85rem;
    margin: 6px 2px 0;
  }
  :global(.temp-fever) {
    color: var(--warn);
    font-weight: 700;
  }
  :global(.temp-high) {
    color: var(--danger);
    font-weight: 800;
  }

  /* --- Formulář pod tabulkou --- */
  .advice {
    background: var(--bg);
    border-radius: 16px;
    padding: 14px 16px;
    margin-bottom: 20px;
  }
  .advice ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
    font-size: 1.08rem;
  }
  .advice li {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .dot {
    flex: none;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--warn);
    transform: translateY(1px);
  }
  .ready .dot {
    background: var(--ok);
  }
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
  }
  .quick button {
    min-height: 48px;
    border-radius: 999px;
    border: 2px solid transparent;
  }
  .quick button.active {
    background: var(--primary-soft);
    border-color: var(--primary);
    color: var(--primary);
  }
  .now {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 4px;
    font-weight: 600;
    font-size: 1.05rem;
  }
  .small {
    font-size: 0.9rem;
    margin: 6px 0 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-top: 18px;
  }
  .grow {
    flex: 1;
    min-width: 160px;
    min-height: 60px;
  }
  .more {
    margin: 20px 2px 0;
    color: var(--muted);
  }
  .more summary {
    cursor: pointer;
    font-weight: 700;
    padding: 8px 0;
  }
  .more .actions {
    margin-top: 8px;
  }
  .file {
    display: inline-flex;
    align-items: center;
    cursor: pointer;
    border-radius: 14px;
    padding: 12px 18px;
    min-height: 54px;
    background: var(--surface-2);
    color: var(--text);
    margin: 0;
  }
  .file input {
    display: none;
  }

  /* --- Záložky listů dole --- */
  .tabs {
    position: sticky;
    bottom: 0;
    z-index: 5;
    display: flex;
    align-items: stretch;
    gap: 2px;
    margin: 24px -16px 0;
    padding: 0 12px;
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--surface-2);
    border-top: 1px solid var(--border);
    overflow-x: auto;
  }
  .tabs button {
    background: none;
    border-radius: 0;
    min-height: 52px;
    white-space: nowrap;
    color: var(--muted);
  }
  .tabs .add {
    font-size: 1.5rem;
    padding: 0 16px;
  }
  .tabs .tab.active {
    background: var(--surface);
    color: var(--primary);
    box-shadow: inset 0 -3px 0 var(--primary);
  }
  @media print {
    .sheet tr.blank,
    .gutter {
      display: none;
    }
  }
</style>
