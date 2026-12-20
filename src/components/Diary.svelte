<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import DoseClock from './DoseClock.svelte';
  import { track } from '../lib/telemetry/track.ts';
  import { PRODUCTS, RULES, SUBSTANCES, productById, substanceById } from '../lib/domain/data.ts';
  import { doseRange, eligibility, formatNumber, productDose } from '../lib/domain/dose.ts';
  import { nextDose, nextDoses, reasonText } from '../lib/domain/schedule.ts';
  import type { DoseEvent } from '../lib/domain/types.ts';
  import {
    addChild,
    ageInMonths,
    childEntries,
    confirmWeight,
    currentIllness,
    deleteChild,
    deleteIllness,
    emptyState,
    illnessEntries,
    illnessSummary,
    illnessesOf,
    isValidBirthDate,
    isWeightStale,
    localStore,
    looksLikeNewIllness,
    newId,
    parseState,
    startIllness,
    updateChild,
    type Child,
    type DiaryState,
    type Entry,
    type IllnessSummary,
  } from '../lib/diary/store.ts';
  import {
    ageLabel,
    amountLabel,
    doseLabel,
    entriesLabel,
    formatDay,
    formatDayRange,
    formatDuration,
    formatShortDay,
    formatTime,
    mgOf,
    parseDecimal,
    strengthLabel,
    toLocalInput,
    unitLabel,
  } from '../lib/format.ts';

  import { META_KEY, mergeBackup, readMeta } from '../lib/diary/store.ts';
  import { initMeta, stableStringify } from '../lib/sync/records.ts';
  import { Sharing } from '../lib/sync/sharing.svelte.ts';
  import SharingPanel from './SharingPanel.svelte';
  import SharingStatus from './SharingStatus.svelte';

  const store = localStore;
  const EMPTY_ROWS = 3;

  let diary = $state<DiaryState>(emptyState());
  let loaded = $state(false);
  let now = $state(Date.now());

  const snapshot = () => $state.snapshot(diary) as DiaryState;

  /** Převezme, co mezitím uložila jiná karta nebo kalkulačka, aby to další uložení nesmazalo. */
  function takeOver() {
    const other = loaded ? store.reload() : undefined;
    if (!other) return;
    const active = diary.activeChildId;
    if (other.children.some((c) => c.id === active)) other.activeChildId = active;
    diary = other;
  }

  const sharing = new Sharing(
    {
      read() {
        takeOver();
        const state = snapshot();
        return { state, meta: readMeta(localStorage) ?? initMeta(state) };
      },
      write(state, meta) {
        localStorage.setItem(META_KEY, JSON.stringify(meta));
        if (stableStringify(state) === stableStringify(snapshot())) return;
        diary = state;
        store.save(state);
        if (state.children.length > 0 && childForm && !childForm.id && !childForm.name) childForm = null;
      },
    },
    () => diary.children.length > 0,
  );

  /** Přišel z pozvánky a ještě není připojený: nabídku dáme nahoru, před prázdný deník. */
  const invited = $derived(!sharing.link && (!!sharing.invite || !!sharing.choice));

  onMount(() => {
    diary = store.load();
    loaded = true;
    if (diary.children.length === 0) childForm = blankChild();
    const params = new URLSearchParams(location.search);
    // Odkaz z kalkulačky (/denik/?lek=…&dite=…) předvybere lék a dítě.
    const wantedChild = params.get('dite');
    if (wantedChild && diary.children.some((c) => c.id === wantedChild)) diary.activeChildId = wantedChild;
    const wanted = params.get('lek');
    if (wanted && productById(wanted)) {
      form.productId = wanted;
      prefillAmount();
    }
    const stopSharing = sharing.start(params);
    if (params.has('sdileny')) history.replaceState(null, '', location.pathname);
    const timer = setInterval(() => (now = Date.now()), 30_000);
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return;
      now = Date.now();
      takeOver();
    };
    addEventListener('storage', takeOver);
    addEventListener('pageshow', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      clearInterval(timer);
      stopSharing();
      removeEventListener('storage', takeOver);
      removeEventListener('pageshow', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  });

  $effect(() => {
    if (!loaded) return;
    store.save(snapshot());
    untrack(() => sharing.saved());
  });

  const child = $derived(diary.children.find((c) => c.id === diary.activeChildId));
  const ageMonths = $derived(child?.birthDate ? ageInMonths(child.birthDate, now) : undefined);

  /** Prohlížený starší deník; undefined = aktuální. Neukládá se – po návratu je vždy vidět aktuální. */
  let viewIllnessId = $state<string | undefined>();
  const current = $derived(child ? currentIllness(diary, child.id) : undefined);
  const illness = $derived(
    (child && diary.illnesses.find((i) => i.id === viewIllnessId && i.childId === child.id)) || current,
  );
  const isCurrent = $derived(illness !== undefined && illness.id === current?.id);
  const summary = $derived(illness ? illnessSummary(diary, illness) : undefined);

  /** Řádky listu od nejstaršího, jako v tabulce – nové přibývají dole. */
  const entries = $derived(illness ? illnessEntries(diary, illness.id) : []);
  /** Všechny řádky dítěte: odstupy a denní maximum hlídáme i přes hranici deníků. */
  const allEntries = $derived(child ? childEntries(diary, child.id) : []);

  const doseEvents = (list: Entry[]): DoseEvent[] =>
    list.flatMap((e) => (e.dose ? [{ at: e.at, substance: e.dose.substance, mg: e.dose.mg }] : []));

  const advice = $derived(
    child ? nextDoses(SUBSTANCES, doseEvents(allEntries), child.weightKg, RULES, now) : [],
  );
  const lastTemperature = $derived(
    [...entries].reverse().find((e) => e.temperatureC !== undefined && e.at <= now),
  );
  /** Naposledy použité přípravky tohoto dítěte – nabízíme je jako rychlou volbu. */
  const recentProducts = $derived.by(() => {
    const ids: string[] = [];
    for (const e of [...allEntries].reverse()) {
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

  // --- Děti -----------------------------------------------------------------

  interface ChildForm {
    id?: string;
    name: string;
    weight: string;
    birthDate: string;
  }
  const blankChild = (): ChildForm => ({ name: '', weight: '', birthDate: '' });

  let childForm = $state<ChildForm | null>(null);
  let childError = $state('');
  const todayInput = toLocalInput(Date.now()).slice(0, 10);

  /** Rozbalený výběr dítěte pod jménem (jen když je dětí víc). */
  let showChildren = $state(false);

  function editChild(c?: Child) {
    childError = '';
    showChildren = false;
    childForm = c
      ? { id: c.id, name: c.name, weight: formatNumber(c.weightKg), birthDate: c.birthDate ?? '' }
      : blankChild();
  }

  function selectChild(c: Child) {
    showChildren = false;
    if (c.id === diary.activeChildId) return;
    diary.activeChildId = c.id;
    childForm = null;
    viewIllnessId = undefined;
    showIllnesses = false;
    newIllnessDismissed = false;
    form = blankEntry();
  }

  function saveChild(event: SubmitEvent) {
    event.preventDefault();
    if (!childForm) return;
    const name = childForm.name.trim();
    const weightKg = parseDecimal(childForm.weight);
    const birthDate = childForm.birthDate || undefined;
    if (!name) return void (childError = 'Napište prosím jméno dítěte.');
    if (!Number.isFinite(weightKg) || weightKg < 2 || weightKg > 150) {
      return void (childError = 'Napište prosím váhu v kilogramech, například 12,5.');
    }
    if (birthDate && (!isValidBirthDate(birthDate) || birthDate > todayInput || birthDate < '1990-01-01')) {
      return void (childError = 'Zkontrolujte prosím datum narození.');
    }
    const at = Date.now();
    if (childForm.id) updateChild(diary, childForm.id, { name, weightKg, birthDate }, at);
    else {
      addChild(diary, { name, weightKg, birthDate }, at);
      track('diary_child_added');
    }
    childForm = null;
    prefillAmount();
  }

  function removeChild(c: Child) {
    if (!confirm(
      sharing.link
        ? `Opravdu smazat ${c.name} se všemi deníky a záznamy? Zmizí i ostatním ve sdíleném deníku.`
        : `Opravdu smazat ${c.name} se všemi deníky a záznamy?`,
    )) return;
    deleteChild(diary, c.id);
    viewIllnessId = undefined;
    childForm = diary.children.length === 0 ? blankChild() : null;
  }

  // --- Deníky (nemoci) ------------------------------------------------------

  let showIllnesses = $state(false);
  let newIllnessDismissed = $state(false);

  const illnessList = $derived<IllnessSummary[]>(
    child ? illnessesOf(diary, child.id).map((i) => illnessSummary(diary, i)) : [],
  );

  function rangeLabel(s: IllnessSummary): string {
    if (s.from === undefined || s.to === undefined) return `od ${formatShortDay(s.illness.startedAt, now)}`;
    return s.illness.id === current?.id
      ? `od ${formatShortDay(s.from, now)}`
      : formatDayRange(s.from, s.to, now);
  }

  function newIllness() {
    if (!child) return;
    startIllness(diary, child.id, Date.now());
    track('diary_illness_started');
    viewIllnessId = undefined;
    showIllnesses = false;
    newIllnessDismissed = true;
    form = blankEntry();
  }

  function openIllness(id: string) {
    viewIllnessId = id === current?.id ? undefined : id;
    showIllnesses = false;
    form = blankEntry();
  }

  function removeIllness() {
    if (!illness || !summary) return;
    if (!confirm(`Smazat deník ${rangeLabel(summary)} (${entriesLabel(summary.count)})?`)) return;
    deleteIllness(diary, illness.id, Date.now());
    viewIllnessId = undefined;
    form = blankEntry();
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

  const offerNewIllness = $derived(
    !!child && isCurrent && !newIllnessDismissed && !form.id && looksLikeNewIllness(diary, child.id, now),
  );

  const formProduct = $derived(form.productId ? productById(form.productId) : undefined);
  const formSubstance = $derived(formProduct ? substanceById(formProduct.substance) : undefined);
  const formAmount = $derived(parseDecimal(form.amount));
  const formMg = $derived(
    formProduct && Number.isFinite(formAmount) && formAmount > 0 ? mgOf(formProduct, formAmount) : undefined,
  );
  const formAt = $derived(form.at === '' ? now : new Date(form.at).getTime());
  const formRecommended = $derived(
    child && formProduct && formSubstance ? productDose(formProduct, formSubstance, child.weightKg) : undefined,
  );

  /** Upozornění k zapisované dávce. Zápis neblokují – deník zaznamenává, co se stalo. */
  const formWarnings = $derived.by(() => {
    const warnings: string[] = [];
    if (!child || !formProduct || !formSubstance) return warnings;
    const check = eligibility(formSubstance, formProduct, child.weightKg, ageMonths);
    if (!check.ok) warnings.push(`${check.problems.join(' ')} Poraďte se prosím s lékařem.`);
    if (formMg === undefined) return warnings;
    const range = doseRange(formSubstance, child.weightKg);
    if (formMg > range.maxMg + 0.01) {
      warnings.push(
        `To je víc než doporučená dávka pro ${formatNumber(child.weightKg)} kg (nejvýše ${formatNumber(range.maxMg, 0)} mg).`,
      );
    }
    if (Number.isFinite(formAt)) {
      const others = allEntries.filter((e) => e.id !== form.id);
      const next = nextDose(formSubstance, doseEvents(others), child.weightKg, RULES, formAt);
      if (!next.availableNow) {
        warnings.push(
          `Na ${formSubstance.name.toLowerCase()} je ještě brzy. Další dávka je možná v ${formatTime(next.availableAt)} (${next.blockedBy.map(reasonText).join(', ')}).`,
        );
      } else if (formMg > next.remainingDailyMg + 0.01) {
        warnings.push(
          `Touto dávkou by dítě dostalo víc, než je maximum za 24 hodin (zbývá ${formatNumber(next.remainingDailyMg, 0)} mg).`,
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
    if (!child || !illness) return;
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

    // Upravovaný řádek zůstává ve svém deníku, nový jde do právě otevřeného.
    const existing = diary.entries.find((e) => e.id === form.id);
    const entry: Entry = { id: form.id ?? newId(), illnessId: existing?.illnessId ?? illness.id, at, temperatureC, dose, note };
    const index = diary.entries.findIndex((e) => e.id === entry.id);
    if (index >= 0) {
      diary.entries[index] = entry;
      track('diary_entry_edited');
    } else {
      diary.entries.push(entry);
      const kind = temperatureC !== undefined ? (dose ? 'both' : 'temperature') : dose ? 'dose' : 'note';
      track('diary_entry_added', { kind });
    }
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
    requestAnimationFrame(() =>
      document.getElementById('zaznam')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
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
    track('diary_backup_saved');
  }

  async function importData(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    importError = '';
    try {
      const next = parseState(JSON.parse(await file.text()));
      if (sharing.link) {
        // Nahrazení by smazalo záznamy celé rodině, proto se jen doplní, co chybí.
        if (!confirm('Ze zálohy doplníme do sdíleného deníku, co v něm chybí. Nic se nesmaže. Pokračovat?')) return;
        const merged = snapshot();
        mergeBackup(merged, next);
        diary = merged;
      } else {
        if (diary.children.length > 0 && !confirm('Obnovení nahradí všechny děti a záznamy v tomto prohlížeči. Pokračovat?')) {
          return;
        }
        diary = next;
      }
      track('diary_backup_restored');
      childForm = null;
      viewIllnessId = undefined;
    } catch (error) {
      importError = error instanceof Error ? error.message : 'Soubor se nepodařilo načíst.';
    }
  }
</script>

{#if !loaded}
  <p class="muted">Otevírám deník…</p>
{:else}
  {#if invited}<SharingPanel {sharing} />{/if}

  {#if childForm}
    <form class="card child-form no-print" onsubmit={saveChild}>
      {#if diary.children.length === 0}
        <h2>Pro koho deník povedeme?</h2>
        <p class="muted">Dítě si zapamatujeme. Podle váhy deník i kalkulačka hlídají správné dávky.</p>
      {:else}
        <h2>{childForm.id ? 'Upravit dítě' : 'Další dítě'}</h2>
      {/if}
      <label>
        Jméno dítěte
        <input type="text" bind:value={childForm.name} autocomplete="off" />
      </label>
      <label>
        Váha (kg)
        <input type="text" inputmode="decimal" placeholder="12,5" bind:value={childForm.weight} autocomplete="off" />
      </label>
      <label>
        Datum narození <span class="muted">(nepovinné)</span>
        <input type="date" max={todayInput} bind:value={childForm.birthDate} />
      </label>
      <p class="muted small">Podle věku upozorníme na léky, které jsou pro dítě ještě brzy.</p>
      {#if childError}<p class="warn">{childError}</p>{/if}
      <div class="actions">
        <button type="submit" class="primary">{childForm.id ? 'Uložit' : 'Uložit dítě'}</button>
        {#if diary.children.length > 0}
          <button type="button" onclick={() => (childForm = null)}>Zrušit</button>
        {/if}
        {#if childForm.id && child}
          <button type="button" class="link danger-link" onclick={() => removeChild(child)}>Smazat dítě</button>
        {/if}
      </div>
    </form>
  {/if}

  {#if child && illness && summary}
    <p class="print-only">
      <strong>{child.name}</strong> · {formatNumber(child.weightKg)} kg{#if ageMonths !== undefined}
        · {ageLabel(ageMonths)}{/if}
      {#if summary.from !== undefined && summary.to !== undefined}
        · {formatDayRange(summary.from, summary.to, now)}
      {/if}
    </p>

    <div class="sheet-title no-print">
      {#if diary.children.length > 1}
        <h1>
          <button
            type="button"
            class="child-switch"
            aria-expanded={showChildren}
            aria-label={`${child.name} – vybrat jiné dítě`}
            onclick={() => (showChildren = !showChildren)}
          >
            <span>{child.name}</span>
            <span class="chevron" aria-hidden="true">{showChildren ? '▴' : '▾'}</span>
          </button>
        </h1>
      {:else}
        <h1>{child.name}</h1>
      {/if}
      <span class="muted">
        {formatNumber(child.weightKg)} kg{#if ageMonths !== undefined} · {ageLabel(ageMonths)}{/if}
      </span>
      <button type="button" class="link" onclick={() => editChild(child)}>upravit</button>
      {#if diary.children.length === 1}
        <button type="button" class="link add-child" onclick={() => editChild()}>+ další dítě</button>
      {/if}
    </div>

    {#if showChildren}
      <div class="card child-list no-print">
        <ul>
          {#each diary.children as c (c.id)}
            <li>
              <button
                type="button"
                class="illness-item"
                class:active={c.id === child.id}
                aria-current={c.id === child.id ? 'true' : undefined}
                onclick={() => selectChild(c)}
              >
                <span>{c.name}</span>
                <span class="muted">{formatNumber(c.weightKg)} kg</span>
              </button>
            </li>
          {/each}
        </ul>
        <button type="button" class="add-child-row" onclick={() => editChild()}>+ Přidat další dítě</button>
      </div>
    {/if}

    {#if isWeightStale(child, now) && !childForm}
      <p class="weight-check no-print">
        <span>Platí ještě váha {formatNumber(child.weightKg)} kg?</span>
        <button type="button" class="link" onclick={() => confirmWeight(diary, child.id, Date.now())}>Ano</button>
        <button type="button" class="link" onclick={() => editChild(child)}>Změnit</button>
      </p>
    {/if}

    <div class="illness-bar no-print">
      <button
        type="button"
        class="illness-switch"
        aria-expanded={showIllnesses}
        onclick={() => (showIllnesses = !showIllnesses)}
      >
        <span>{isCurrent ? 'Nemoc' : 'Starší nemoc'} {rangeLabel(summary)}</span>
        <span class="chevron" aria-hidden="true">{showIllnesses ? '▴' : '▾'}</span>
      </button>
    </div>

    {#if showIllnesses}
      <div class="card illness-list no-print">
        <button type="button" class="primary new-illness" onclick={newIllness}>+ Nová nemoc</button>
        <ul>
          {#each illnessList as s (s.illness.id)}
            <li>
              <button
                type="button"
                class="illness-item"
                class:active={s.illness.id === illness.id}
                onclick={() => openIllness(s.illness.id)}
              >
                <span>
                  {rangeLabel(s)}
                  {#if s.illness.id === current?.id}<span class="badge">aktuální</span>{/if}
                </span>
                <span class="muted">{entriesLabel(s.count)}</span>
              </button>
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if !isCurrent}
      <div class="old-banner no-print">
        <span>Prohlížíte starší nemoc.</span>
        <button type="button" class="primary" onclick={() => openIllness(current!.id)}>Zpět na aktuální</button>
      </div>
    {/if}

    {#if offerNewIllness && summary.to !== undefined}
      <div class="card prompt no-print">
        <p><strong>Poslední záznam: {formatDay(summary.to)}</strong><br />Je to nová nemoc?</p>
        <div class="actions">
          <button type="button" class="primary" onclick={newIllness}>Začít nový deník</button>
          <button type="button" onclick={() => (newIllnessDismissed = true)}>Pokračovat v tomto</button>
        </div>
      </div>
    {/if}

    {#if sharing.link}<SharingStatus {sharing} {now} />{/if}

    {#if isCurrent}
      <div class="no-print"><DoseClock doses={doseEvents(allEntries)} weightKg={child.weightKg} /></div>
    {/if}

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
          {#each Array(isCurrent ? EMPTY_ROWS : 0) as _, i}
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
    {:else if !isCurrent}
      <p class="muted tip no-print">V tomto deníku nejsou žádné záznamy.</p>
    {/if}

    {#if isCurrent || form.id}
      <form class="card entry-form no-print" id="zaznam" onsubmit={saveEntry}>
        {#if !form.id}
          <div class="advice" aria-live="polite">
            <h2>Co můžete podat teď</h2>
            {#if sharing.link && !sharing.isFresh(now)}
              <p class="partial">Jen podle zápisů v tomto telefonu.</p>
            {/if}
            <ul>
              {#each advice as a}
                {@const substance = substanceById(a.substance)}
                {@const allowed = eligibility(substance, undefined, child.weightKg, ageMonths).ok}
                <li class:ready={a.availableNow && allowed}>
                  <span class="dot" aria-hidden="true"></span>
                  <span>
                    <strong>{substance.name}</strong>
                    {#if !allowed}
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
              Správná dávka pro {formatNumber(child.weightKg)} kg: {doseLabel(formProduct, formRecommended)}.
            {:else if formRecommended}
              Tento lék se pro {formatNumber(child.weightKg)} kg nehodí.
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
  {/if}

  {#if sharing.available && !invited}<SharingPanel {sharing} />{/if}

  <details class="more no-print">
    <summary>Tisk a záloha</summary>
    <div class="actions">
      {#if child && entries.length > 0}
        <button type="button" onclick={() => (track('diary_printed'), window.print())}>Vytisknout pro lékaře</button>
      {/if}
      {#if diary.children.length > 0}
        <button type="button" onclick={exportData}>Uložit zálohu</button>
      {/if}
      <label class="file">
        Obnovit ze zálohy
        <input type="file" accept="application/json,.json" onchange={importData} />
      </label>
    </div>
    {#if importError}<p class="danger">{importError}</p>{/if}
    {#if child && illness && !isCurrent}
      <p><button type="button" class="link danger-link" onclick={removeIllness}>Smazat tento starší deník</button></p>
    {/if}
    <p class="muted small">
      {#if sharing.link}
        Záznamy jsou v tomto telefonu a ve sdílené tabulce ve vašem účtu Google. Nám se neposílají.
      {:else}
        Záznamy zůstávají jen v tomto telefonu nebo počítači, nikam se neposílají. Když smažete data
        prohlížeče, zmizí – proto si je můžete uložit do souboru.
      {/if}
    </p>
  </details>
{/if}

<style>
  h2,
  .entry-form h2,
  .child-form h2 {
    margin: 0 0 8px;
    font-size: 1.2rem;
  }
  .sheet-title {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 12px 0 10px;
  }
  .sheet-title .muted {
    white-space: nowrap;
  }
  .sheet-title h1 {
    margin: 0;
    font-size: 1.7rem;
  }

  .child-switch {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    margin: -6px 0 -6px -12px;
    padding: 4px 12px;
    border-radius: 14px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  .child-switch:hover,
  .child-switch[aria-expanded='true'] {
    background: var(--surface-2);
  }
  .child-switch .chevron {
    font-size: 1rem;
  }
  .add-child {
    margin-left: auto;
    white-space: nowrap;
  }
  .child-list {
    margin-bottom: 14px;
  }
  .child-list ul {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .add-child-row {
    width: 100%;
    min-height: 52px;
    border-radius: 14px;
    background: none;
    border: 2px dashed var(--border);
    color: var(--primary);
    font-weight: 700;
  }

  .sheet-title + .weight-check {
    margin-top: -4px;
  }
  .weight-check {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
    margin: 0 0 10px;
    padding: 8px 14px;
    border-radius: 14px;
    background: var(--warn-soft);
    color: var(--text);
  }
  .weight-check button {
    min-height: 40px;
    font-weight: 700;
  }

  .partial {
    margin: 0 0 10px;
    color: var(--warn);
    font-weight: 700;
  }

  /* --- Deníky (nemoci) --- */
  .illness-bar {
    margin: 0 0 10px;
  }
  .illness-switch {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 8px 16px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text);
    font-weight: 700;
  }
  .chevron {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .illness-list {
    margin-bottom: 14px;
  }
  .new-illness {
    width: 100%;
    min-height: 54px;
  }
  .illness-list ul {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .illness-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 52px;
    padding: 10px 14px;
    border-radius: 14px;
    background: var(--bg);
    border: 2px solid transparent;
    color: var(--text);
    text-align: left;
  }
  .illness-item.active {
    border-color: var(--primary);
    background: var(--primary-soft);
  }
  .illness-item .muted {
    font-weight: 600;
    font-size: 0.92rem;
    white-space: nowrap;
  }
  .badge {
    display: inline-block;
    margin-left: 6px;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--primary);
    color: var(--on-primary);
    font-size: 0.78rem;
    vertical-align: 2px;
  }
  .old-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin: 0 0 10px;
    padding: 10px 14px;
    border-radius: 14px;
    background: var(--primary-soft);
    font-weight: 700;
  }
  .old-banner button {
    min-height: 44px;
  }
  .prompt {
    margin-bottom: 14px;
  }
  .prompt p {
    margin: 0;
    font-size: 1.08rem;
  }
  .prompt .actions {
    margin-top: 12px;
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

  @media print {
    .sheet tr.blank,
    .gutter {
      display: none;
    }
  }
</style>
