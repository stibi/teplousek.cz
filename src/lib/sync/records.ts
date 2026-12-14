/**
 * Synchronizace po záznamech (dítě, nemoc, řádek deníku).
 *
 * Data deníku zůstávají v `DiaryState`. Vedle nich se vede `SyncMeta`: ke každému záznamu
 * čas poslední změny a otisk obsahu, u smazaných „náhrobek“. Při každém uložení se stav porovná
 * s metadaty (`reconcile`), takže rozhraní o synchronizaci nemusí vědět.
 *
 * Slučování: vyhrává novější změna záznamu (last-writer-wins), při shodném čase rozhodne
 * otisk, aby všechna zařízení dospěla ke stejnému výsledku. Nastavení zařízení
 * (`activeChildId`) se nesynchronizuje.
 */
import type { Child, DiaryState, Entry, Illness } from '../diary/store.ts';

export type RecordKind = 'child' | 'illness' | 'entry';
export type RecordData = Child | Illness | Entry;

export interface SyncRecord {
  kind: RecordKind;
  id: string;
  /** Epoch ms poslední změny. */
  updatedAt: number;
  /** Náhrobek: záznam byl smazán. */
  deleted?: true;
  /** Obsah; u náhrobku chybí. */
  data?: RecordData;
}

export interface RecordMeta {
  updatedAt: number;
  /** Otisk obsahu živého záznamu. */
  hash?: string;
  deleted?: true;
}

export interface SyncMeta {
  version: 1;
  /** Známé verze všech záznamů v tomto zařízení, včetně náhrobků. Klíč `kind:id`. */
  records: Record<string, RecordMeta>;
  /** Verze, které jsou podle posledního stažení (nebo odeslání) u poskytovatele. */
  remote: Record<string, RecordMeta>;
  lastSyncAt?: number;
}

export const emptyMeta = (): SyncMeta => ({ version: 1, records: {}, remote: {} });

export const keyOf = (kind: RecordKind, id: string): string => `${kind}:${id}`;

function parseKey(key: string): { kind: RecordKind; id: string } {
  const i = key.indexOf(':');
  return { kind: key.slice(0, i) as RecordKind, id: key.slice(i + 1) };
}

/** JSON se seřazenými klíči – stejný obsah dá na každém zařízení stejný řetězec. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Krátký otisk obsahu (FNV-1a, 2 × 32 bitů). Slouží jen k poznání změny, ne k zabezpečení. */
export function hashOf(data: RecordData): string {
  const text = stableStringify(data);
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** Všechny živé záznamy stavu podle klíče. */
export function recordsOf(state: DiaryState): Map<string, { kind: RecordKind; data: RecordData }> {
  const map = new Map<string, { kind: RecordKind; data: RecordData }>();
  for (const c of state.children) map.set(keyOf('child', c.id), { kind: 'child', data: c });
  for (const i of state.illnesses) map.set(keyOf('illness', i.id), { kind: 'illness', data: i });
  for (const e of state.entries) map.set(keyOf('entry', e.id), { kind: 'entry', data: e });
  return map;
}

/** Čas změny, který je vždy novější než předchozí verze – i když hodiny zařízení jdou pozadu. */
const nextVersion = (previous: number | undefined, now: number): number =>
  previous === undefined ? now : Math.max(now, previous + 1);

/**
 * Metadata pro data, která existovala před synchronizací. Čas 0 znamená „starší než cokoli
 * u poskytovatele“: při připojení ke sdílenému deníku vyhraje jeho verze.
 */
export function initMeta(state: DiaryState): SyncMeta {
  const meta = emptyMeta();
  for (const [key, { data }] of recordsOf(state)) meta.records[key] = { updatedAt: 0, hash: hashOf(data) };
  return meta;
}

/**
 * Zapíše do metadat lokální změny stavu: nové a změněné záznamy dostanou nový čas, chybějící
 * náhrobek. Vrací počet změněných záznamů.
 */
export function reconcile(state: DiaryState, meta: SyncMeta, now: number): number {
  let changed = 0;
  const live = recordsOf(state);
  for (const [key, { data }] of live) {
    const hash = hashOf(data);
    const known = meta.records[key];
    if (known && !known.deleted && known.hash === hash) continue;
    meta.records[key] = { updatedAt: nextVersion(known?.updatedAt, now), hash };
    changed++;
  }
  for (const [key, known] of Object.entries(meta.records)) {
    if (known.deleted || live.has(key)) continue;
    meta.records[key] = { updatedAt: nextVersion(known.updatedAt, now), deleted: true };
    changed++;
  }
  return changed;
}

/** Deterministické pořadí dvou verzí se stejným časem; stejné na všech zařízeních. */
const tieKey = (v: RecordMeta): string => (v.deleted ? '0' : `1${v.hash ?? ''}`);

/** Kladné, když je verze `a` novější než `b` (nebo při shodném čase vyhrává v pořadí). */
export function compareVersions(a: RecordMeta, b: RecordMeta | undefined): number {
  if (!b) return 1;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt - b.updatedAt;
  const ka = tieKey(a);
  const kb = tieKey(b);
  return ka === kb ? 0 : ka > kb ? 1 : -1;
}

export function versionOf(r: SyncRecord): RecordMeta {
  return r.deleted ? { updatedAt: r.updatedAt, deleted: true } : { updatedAt: r.updatedAt, hash: hashOf(r.data!) };
}

/** Záznamy, které má zařízení novější, než jaké jsou u poskytovatele. */
export function pending(state: DiaryState, meta: SyncMeta): SyncRecord[] {
  const live = recordsOf(state);
  const out: SyncRecord[] = [];
  for (const [key, known] of Object.entries(meta.records)) {
    if (compareVersions(known, meta.remote[key]) <= 0) continue;
    const { kind, id } = parseKey(key);
    if (known.deleted) {
      out.push({ kind, id, updatedAt: known.updatedAt, deleted: true });
    } else {
      const record = live.get(key);
      if (record) out.push({ kind, id, updatedAt: known.updatedAt, data: record.data });
    }
  }
  return out;
}

function isValidRecord(r: SyncRecord): boolean {
  if (!r || typeof r.id !== 'string' || !Number.isFinite(r.updatedAt)) return false;
  if (r.kind !== 'child' && r.kind !== 'illness' && r.kind !== 'entry') return false;
  if (r.deleted) return true;
  return typeof r.data === 'object' && r.data !== null && r.data.id === r.id;
}

function listOf(state: DiaryState, kind: RecordKind): RecordData[] {
  return kind === 'child' ? state.children : kind === 'illness' ? state.illnesses : state.entries;
}

function upsert(state: DiaryState, kind: RecordKind, data: RecordData): void {
  const list = listOf(state, kind);
  const index = list.findIndex((x) => x.id === data.id);
  if (index >= 0) list[index] = data;
  else list.push(data);
}

function remove(state: DiaryState, kind: RecordKind, id: string): RecordData | undefined {
  const list = listOf(state, kind);
  const index = list.findIndex((x) => x.id === id);
  if (index < 0) return undefined;
  return list.splice(index, 1)[0];
}

function parentKey(kind: RecordKind, data: RecordData): string | undefined {
  if (kind === 'illness') return keyOf('child', (data as Illness).childId);
  if (kind === 'entry') return keyOf('illness', (data as Entry).illnessId);
  return undefined;
}

/**
 * Sloučí do stavu kompletní obsah poskytovatele. `remoteRecords` musí být všechny záznamy,
 * které poskytovatel má: co v nich chybí, to podle metadat u poskytovatele není a odešle se.
 *
 * Smazání rodiče (dítěte, nemoci) nepřebije záznam, o kterém mazající zařízení nevědělo:
 * když tu zůstane živý řádek smazané nemoci, nemoc se vrátí (a odešle znovu). Žádná
 * zapsaná dávka tak nezmizí z výpočtu další dávky.
 *
 * Vrací počet záznamů, které se ve stavu změnily.
 */
export function applyRemote(state: DiaryState, meta: SyncMeta, remoteRecords: SyncRecord[], now: number): number {
  let changed = 0;
  const removed = new Map<string, RecordData>();
  const seen: Record<string, RecordMeta> = {};

  for (const r of remoteRecords) {
    if (!isValidRecord(r)) continue;
    const key = keyOf(r.kind, r.id);
    const version = versionOf(r);
    if (compareVersions(version, seen[key]) > 0) seen[key] = version;
    // Stejná nebo starší verze než lokální se nepřepisuje.
    if (compareVersions(version, meta.records[key]) <= 0) continue;
    if (r.deleted) {
      const old = remove(state, r.kind, r.id);
      if (old) {
        removed.set(key, old);
        changed++;
      }
      meta.records[key] = version;
    } else {
      upsert(state, r.kind, structuredClone(r.data!));
      removed.delete(key);
      meta.records[key] = version;
      changed++;
    }
  }
  meta.remote = seen;

  // Vrátit smazané rodiče, pod kterými zůstal živý záznam (řádek → nemoc → dítě).
  const live = recordsOf(state);
  let restoredSome = true;
  while (restoredSome) {
    restoredSome = false;
    for (const [, { kind, data }] of recordsOf(state)) {
      const parent = parentKey(kind, data);
      if (!parent || live.has(parent)) continue;
      const old = removed.get(parent);
      if (!old) continue;
      const { kind: parentKind } = parseKey(parent);
      upsert(state, parentKind, old);
      removed.delete(parent);
      live.set(parent, { kind: parentKind, data: old });
      meta.records[parent] = { updatedAt: nextVersion(meta.records[parent]?.updatedAt, now), hash: hashOf(old) };
      restoredSome = true;
      changed++;
    }
  }

  if (!state.children.some((c) => c.id === state.activeChildId)) state.activeChildId = state.children[0]?.id;
  return changed;
}
