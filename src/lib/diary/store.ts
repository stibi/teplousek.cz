import type { SubstanceId } from '../domain/types.ts';
import type { LocalReplica } from '../sync/engine.ts';
import { initMeta, reconcile, type SyncMeta } from '../sync/records.ts';

/** Dítě nastavené jednou („moje děti“); sdílí ho deník i kalkulačka. */
export interface Child {
  id: string;
  name: string;
  weightKg: number;
  /** Kdy byla váha naposledy zadána nebo potvrzena (epoch ms). */
  weightUpdatedAt: number;
  /** Datum narození YYYY-MM-DD, nepovinné. */
  birthDate?: string;
}

/** Jeden deník = jedna nemoc jednoho dítěte. */
export interface Illness {
  id: string;
  childId: string;
  /** Epoch ms. Nejnovější deník dítěte je ten aktuální. */
  startedAt: number;
}

export interface EntryDose {
  substance: SubstanceId;
  productId: string;
  /** Podané množství v jednotkách přípravku (ml nebo kusy). */
  amount: number;
  mg: number;
}

export interface Entry {
  id: string;
  illnessId: string;
  /** Epoch ms. */
  at: number;
  temperatureC?: number;
  dose?: EntryDose;
  note?: string;
}

export interface DiaryState {
  version: 2;
  children: Child[];
  illnesses: Illness[];
  entries: Entry[];
  activeChildId?: string;
}

/**
 * Rozhraní úložiště deníku. Zatím existuje jen implementace nad localStorage;
 * cloudové tabulky (Google Sheets, Office 365) se později připojí za stejné rozhraní.
 */
export interface DiaryStore {
  load(): DiaryState;
  save(state: DiaryState): void;
  /**
   * Stav, který mezitím uložila jiná karta prohlížeče (nebo kalkulačka); undefined = beze změny.
   * Stránka ho musí převzít, než něco uloží: ukládá se vždy celý stav a cizí řádky by jinak
   * vypadaly jako smazané.
   */
  reload(): DiaryState | undefined;
}

export const KEY = 'teplousek.denik.v2';
/** Původní formát (jedna nekonečná tabulka na dítě). Při migraci se nemaže – zůstává jako záloha. */
export const V1_KEY = 'teplousek.denik.v1';
/** Verze záznamů pro synchronizaci (viz src/lib/sync/records.ts). Patří jen tomuto zařízení. */
export const META_KEY = 'teplousek.sync.v1';
/** Sem se odloží data, která nešla přečíst, než je přepíše prázdný deník. */
export const BROKEN_KEY = 'teplousek.denik.poskozeno';

/** Po kolika dnech se zeptáme, jestli váha ještě platí. Jen připomínka v rozhraní, ne lékařská hodnota. */
export const WEIGHT_STALE_DAYS = 90;
/** Po kolika dnech bez záznamu nabídneme založit deník pro novou nemoc. */
export const NEW_ILLNESS_AFTER_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export const emptyState = (): DiaryState => ({ version: 2, children: [], illnesses: [], entries: [] });

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// --- Načtení, validace a migrace --------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseDose(raw: unknown): EntryDose | undefined {
  if (!isObject(raw)) return undefined;
  const { substance, productId, amount, mg } = raw;
  if (typeof substance !== 'string' || typeof productId !== 'string' || !isNumber(amount) || !isNumber(mg)) {
    return undefined;
  }
  return { substance: substance as SubstanceId, productId, amount, mg };
}

/** Společná část řádku v1 i v2; kontext (dítě/deník) doplní volající. */
function parseEntryBody(raw: Record<string, unknown>): Omit<Entry, 'illnessId'> | undefined {
  if (typeof raw.id !== 'string' || !isNumber(raw.at)) return undefined;
  const entry: Omit<Entry, 'illnessId'> = { id: raw.id, at: raw.at };
  if (isNumber(raw.temperatureC)) entry.temperatureC = raw.temperatureC;
  const dose = parseDose(raw.dose);
  if (dose) entry.dose = dose;
  if (typeof raw.note === 'string' && raw.note !== '') entry.note = raw.note;
  return entry;
}

export function isValidBirthDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Převede data verze 1 na verzi 2: každé dítě dostane jeden deník se všemi svými řádky. */
function migrateV1(data: Record<string, unknown>, now: number): DiaryState {
  const state = emptyState();
  const rawPatients = Array.isArray(data.patients) ? data.patients : [];
  const rawEntries = Array.isArray(data.entries) ? data.entries : [];
  for (const p of rawPatients) {
    if (!isObject(p) || typeof p.id !== 'string' || typeof p.name !== 'string' || !isNumber(p.weightKg)) continue;
    if (state.children.some((c) => c.id === p.id)) continue;
    const illnessId = newId();
    const entries: Entry[] = [];
    for (const e of rawEntries) {
      if (!isObject(e) || e.patientId !== p.id) continue;
      const body = parseEntryBody(e);
      if (body) entries.push({ ...body, illnessId });
    }
    // Verze 1 neznala datum vážení; nejblíž mu je první záznam dítěte.
    const firstAt = entries.length > 0 ? Math.min(...entries.map((e) => e.at)) : now;
    state.children.push({ id: p.id, name: p.name, weightKg: p.weightKg, weightUpdatedAt: Math.min(firstAt, now) });
    state.illnesses.push({ id: illnessId, childId: p.id, startedAt: firstAt });
    state.entries.push(...entries);
  }
  const active = typeof data.activePatientId === 'string' ? data.activePatientId : undefined;
  state.activeChildId = state.children.some((c) => c.id === active) ? active : state.children[0]?.id;
  return state;
}

function parseV2(data: Record<string, unknown>, now: number): DiaryState {
  if (!Array.isArray(data.children) || !Array.isArray(data.illnesses) || !Array.isArray(data.entries)) {
    throw new Error('Poškozená data deníku.');
  }
  const state = emptyState();
  for (const c of data.children) {
    if (!isObject(c) || typeof c.id !== 'string' || typeof c.name !== 'string' || !isNumber(c.weightKg)) continue;
    if (state.children.some((x) => x.id === c.id)) continue;
    const child: Child = {
      id: c.id,
      name: c.name,
      weightKg: c.weightKg,
      weightUpdatedAt: isNumber(c.weightUpdatedAt) ? c.weightUpdatedAt : now,
    };
    if (isValidBirthDate(c.birthDate)) child.birthDate = c.birthDate;
    state.children.push(child);
  }
  const childIds = new Set(state.children.map((c) => c.id));
  for (const i of data.illnesses) {
    if (!isObject(i) || typeof i.id !== 'string' || typeof i.childId !== 'string' || !isNumber(i.startedAt)) continue;
    if (!childIds.has(i.childId) || state.illnesses.some((x) => x.id === i.id)) continue;
    state.illnesses.push({ id: i.id, childId: i.childId, startedAt: i.startedAt });
  }
  const illnessIds = new Set(state.illnesses.map((i) => i.id));
  for (const e of data.entries) {
    if (!isObject(e) || typeof e.illnessId !== 'string' || !illnessIds.has(e.illnessId)) continue;
    const body = parseEntryBody(e);
    if (body) state.entries.push({ ...body, illnessId: e.illnessId });
  }
  const active = typeof data.activeChildId === 'string' ? data.activeChildId : undefined;
  state.activeChildId = childIds.has(active ?? '') ? active : state.children[0]?.id;
  // Každé dítě má aspoň jeden deník, aby bylo kam zapisovat.
  for (const c of state.children) ensureIllness(state, c.id, now);
  return state;
}

/** Načte data deníku ve verzi 1 nebo 2 (úložiště i soubor se zálohou) a vrátí verzi 2. */
export function parseState(raw: unknown, now = Date.now()): DiaryState {
  if (!isObject(raw)) throw new Error('Neplatný formát dat.');
  if (raw.version === 2) return parseV2(raw, now);
  if (raw.version === 1 && Array.isArray(raw.patients) && Array.isArray(raw.entries)) return migrateV1(raw, now);
  throw new Error('Neznámá verze nebo poškozená data deníku.');
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function readMeta(s: KeyValueStorage): SyncMeta | undefined {
  try {
    const raw = JSON.parse(s.getItem(META_KEY) ?? 'null');
    if (raw?.version === 1 && typeof raw.records === 'object' && typeof raw.remote === 'object') return raw;
  } catch {
    // poškozená metadata se založí znovu
  }
  return undefined;
}

function readState(s: KeyValueStorage): DiaryState {
  const raw = s.getItem(KEY);
  if (raw) return parseState(JSON.parse(raw));
  const old = s.getItem(V1_KEY);
  return old ? parseState(JSON.parse(old)) : emptyState();
}

/**
 * Úložiště nad localStorage. Každé uložení zároveň zapíše do metadat, které záznamy se
 * změnily, aby je synchronizace mohla odeslat.
 */
export function createStore(storage: () => KeyValueStorage | undefined, now: () => number = Date.now): DiaryStore {
  /** Co tato stránka naposledy četla nebo zapsala. */
  let lastRaw: string | null = null;
  return {
    load() {
      try {
        const s = storage();
        if (!s) return emptyState();
        const raw = s.getItem(KEY);
        let state: DiaryState;
        let readable = true;
        try {
          state = readState(s);
        } catch {
          readable = false;
          state = emptyState();
          if (raw) s.setItem(BROKEN_KEY, raw);
        }
        if (!raw && readable && s.getItem(V1_KEY)) s.setItem(KEY, JSON.stringify(state));
        // Chybějící nebo nečitelná data nejsou smazání: bez nových metadat by se při dalším
        // uložení všechno označilo za smazané, i ve sdíleném deníku.
        if (!raw || !readable || !readMeta(s)) s.setItem(META_KEY, JSON.stringify(initMeta(state)));
        lastRaw = s.getItem(KEY);
        return state;
      } catch {
        return emptyState();
      }
    },
    save(state) {
      try {
        const s = storage();
        if (!s) return;
        const meta = readMeta(s) ?? initMeta(readState(s));
        reconcile(state, meta, now());
        const raw = JSON.stringify(state);
        s.setItem(KEY, raw);
        lastRaw = raw;
        s.setItem(META_KEY, JSON.stringify(meta));
      } catch {
        // Úložiště nedostupné (soukromé okno, plná kvóta) – deník funguje jen do zavření stránky.
      }
    },
    reload() {
      try {
        const raw = storage()?.getItem(KEY);
        if (!raw || raw === lastRaw) return undefined;
        const state = parseState(JSON.parse(raw));
        lastRaw = raw;
        return state;
      } catch {
        return undefined;
      }
    },
  };
}

/** Stav a metadata v localStorage pro `syncOnce`. */
export function createReplica(storage: KeyValueStorage): LocalReplica {
  return {
    read() {
      const state = readState(storage);
      return { state, meta: readMeta(storage) ?? initMeta(state) };
    },
    write(state, meta) {
      storage.setItem(KEY, JSON.stringify(state));
      storage.setItem(META_KEY, JSON.stringify(meta));
    },
  };
}

export const localStore: DiaryStore = createStore(() =>
  typeof localStorage === 'undefined' ? undefined : localStorage,
);

// --- Práce s dětmi a deníky -------------------------------------------------

/** Deníky dítěte od nejnovějšího. */
export function illnessesOf(state: DiaryState, childId: string): Illness[] {
  return state.illnesses.filter((i) => i.childId === childId).sort((a, b) => b.startedAt - a.startedAt);
}

export function currentIllness(state: DiaryState, childId: string): Illness | undefined {
  return illnessesOf(state, childId)[0];
}

function ensureIllness(state: DiaryState, childId: string, now: number): Illness {
  const current = currentIllness(state, childId);
  if (current) return current;
  const illness = { id: newId(), childId, startedAt: now };
  state.illnesses.push(illness);
  return illness;
}

/** Řádky jednoho deníku od nejstaršího. */
export function illnessEntries(state: DiaryState, illnessId: string): Entry[] {
  return state.entries.filter((e) => e.illnessId === illnessId).sort((a, b) => a.at - b.at);
}

/** Všechny řádky dítěte napříč deníky – z nich se počítá, kdy smí další dávka. */
export function childEntries(state: DiaryState, childId: string): Entry[] {
  const ids = new Set(state.illnesses.filter((i) => i.childId === childId).map((i) => i.id));
  return state.entries.filter((e) => ids.has(e.illnessId)).sort((a, b) => a.at - b.at);
}

export function addChild(
  state: DiaryState,
  data: { name: string; weightKg: number; birthDate?: string },
  now: number,
): Child {
  const child: Child = { id: newId(), name: data.name, weightKg: data.weightKg, weightUpdatedAt: now };
  if (data.birthDate) child.birthDate = data.birthDate;
  state.children.push(child);
  ensureIllness(state, child.id, now);
  state.activeChildId = child.id;
  return child;
}

export function updateChild(
  state: DiaryState,
  id: string,
  data: { name: string; weightKg: number; birthDate?: string },
  now: number,
): void {
  const child = state.children.find((c) => c.id === id);
  if (!child) return;
  if (child.weightKg !== data.weightKg) child.weightUpdatedAt = now;
  child.name = data.name;
  child.weightKg = data.weightKg;
  if (data.birthDate) child.birthDate = data.birthDate;
  else delete child.birthDate;
}

export function confirmWeight(state: DiaryState, id: string, now: number): void {
  const child = state.children.find((c) => c.id === id);
  if (child) child.weightUpdatedAt = now;
}

export function deleteChild(state: DiaryState, id: string): void {
  const illnessIds = new Set(state.illnesses.filter((i) => i.childId === id).map((i) => i.id));
  state.entries = state.entries.filter((e) => !illnessIds.has(e.illnessId));
  state.illnesses = state.illnesses.filter((i) => i.childId !== id);
  state.children = state.children.filter((c) => c.id !== id);
  if (state.activeChildId === id) state.activeChildId = state.children[0]?.id;
}

/** Založí deník pro novou nemoc. Prázdný aktuální deník se znovu použije, aby nevznikaly prázdné. */
export function startIllness(state: DiaryState, childId: string, now: number): Illness {
  const current = currentIllness(state, childId);
  if (current && !state.entries.some((e) => e.illnessId === current.id)) {
    current.startedAt = now;
    return current;
  }
  const illness = { id: newId(), childId, startedAt: now };
  state.illnesses.push(illness);
  return illness;
}

/** Smaže deník i s řádky. Dítě vždy zůstane s aspoň jedním (případně novým prázdným) deníkem. */
export function deleteIllness(state: DiaryState, illnessId: string, now: number): void {
  const illness = state.illnesses.find((i) => i.id === illnessId);
  if (!illness) return;
  state.entries = state.entries.filter((e) => e.illnessId !== illnessId);
  state.illnesses = state.illnesses.filter((i) => i.id !== illnessId);
  ensureIllness(state, illness.childId, now);
}

export interface IllnessSummary {
  illness: Illness;
  count: number;
  /** První a poslední záznam; bez záznamů obojí undefined. */
  from?: number;
  to?: number;
}

export function illnessSummary(state: DiaryState, illness: Illness): IllnessSummary {
  const entries = illnessEntries(state, illness.id);
  return { illness, count: entries.length, from: entries[0]?.at, to: entries.at(-1)?.at };
}

/** Celé měsíce věku k danému okamžiku. */
export function ageInMonths(birthDate: string, now: number): number {
  const [y, m, d] = birthDate.split('-').map(Number) as [number, number, number];
  const today = new Date(now);
  let months = (today.getFullYear() - y) * 12 + (today.getMonth() - (m - 1));
  if (today.getDate() < d) months -= 1;
  return Math.max(0, months);
}

export function isWeightStale(child: Child, now: number): boolean {
  return now - child.weightUpdatedAt > WEIGHT_STALE_DAYS * DAY_MS;
}

/** Je poslední záznam aktuálního deníku tak starý, že jde spíš o novou nemoc? */
export function looksLikeNewIllness(state: DiaryState, childId: string, now: number): boolean {
  const current = currentIllness(state, childId);
  if (!current) return false;
  const last = illnessEntries(state, current.id).at(-1);
  return last !== undefined && now - last.at > NEW_ILLNESS_AFTER_DAYS * DAY_MS;
}

// --- Spojování dvou deníků --------------------------------------------------

/**
 * Doplní do stavu, co je v záloze a ve stavu chybí; co už tu je, se nemění. Pro obnovení ve
 * sdíleném deníku, kde by nahrazení celého stavu smazalo záznamy celé rodině.
 * Vrací počet doplněných řádků.
 */
export function mergeBackup(state: DiaryState, backup: DiaryState): number {
  const known = new Set(state.entries.map((e) => e.id));
  const entries = backup.entries.filter((e) => !known.has(e.id));
  const withEntries = new Set(entries.map((e) => e.illnessId));
  const childIds = new Set(state.children.map((c) => c.id));
  const newChildren = backup.children.filter((c) => !childIds.has(c.id));
  const newChildIds = new Set(newChildren.map((c) => c.id));
  const illnessIds = new Set(state.illnesses.map((i) => i.id));
  // Prázdný deník se přidá jen novému dítěti, aby při obnovení nepřibývaly prázdné.
  const illnesses = backup.illnesses.filter(
    (i) => !illnessIds.has(i.id) && (withEntries.has(i.id) || newChildIds.has(i.childId)),
  );
  state.children.push(...newChildren);
  state.illnesses.push(...illnesses);
  state.entries.push(...entries);
  state.activeChildId ??= state.children[0]?.id;
  return entries.length;
}

const sameName = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase('cs') === b.trim().toLocaleLowerCase('cs');

/**
 * Děti založené zvlášť na dvou telefonech spojí podle jména: deníky místního dítěte přejdou
 * pod sdílené. Dvě stejná děti by rozdělila dávky a výpočet další dávky by je neviděl všechny.
 */
export function adoptSharedChildren(state: DiaryState, shared: Child[]): void {
  const sharedIds = new Set(shared.map((c) => c.id));
  for (const local of [...state.children]) {
    if (sharedIds.has(local.id)) continue;
    const match = shared.find((c) => sameName(c.name, local.name));
    if (!match) continue;
    const used = new Set(state.entries.map((e) => e.illnessId));
    state.illnesses = state.illnesses.filter((i) => i.childId !== local.id || used.has(i.id));
    for (const i of state.illnesses) if (i.childId === local.id) i.childId = match.id;
    state.children = state.children.filter((c) => c.id !== local.id);
    if (state.activeChildId === local.id) state.activeChildId = match.id;
  }
}
