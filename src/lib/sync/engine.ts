import type { DiaryState } from '../diary/store.ts';
import {
  applyRemote,
  compareVersions,
  keyOf,
  pending,
  reconcile,
  versionOf,
  type SyncMeta,
  type SyncRecord,
} from './records.ts';

/**
 * Sdílené úložiště (Google Sheets, později Office 365). Poskytovatel jen ukládá záznamy;
 * o slučování rozhoduje aplikace, takže každý poskytovatel umí totéž.
 */
export interface SyncProvider {
  /** Všechny záznamy, které poskytovatel má, včetně náhrobků. */
  pull(): Promise<SyncRecord[]>;
  /** Uloží záznamy; existující se stejným `kind` a `id` přepíše. */
  push(records: SyncRecord[]): Promise<void>;
}

/**
 * Přístup k aktuálnímu stavu zařízení. Čte se znovu po každém čekání na síť, aby se
 * neztratilo, co mezitím rodič zapsal.
 */
export interface LocalReplica {
  read(): { state: DiaryState; meta: SyncMeta };
  write(state: DiaryState, meta: SyncMeta): void;
}

export interface SyncResult {
  /** Kolik záznamů se změnilo v zařízení. */
  received: number;
  /** Kolik záznamů se odeslalo poskytovateli. */
  sent: number;
}

/**
 * Jedno kolo synchronizace: stáhnout vše, sloučit, odeslat, co poskytovatel ještě nemá.
 * Když síť selže, nic se neztratí: neodeslané změny zůstanou čekat na další kolo.
 */
export async function syncOnce(provider: SyncProvider, local: LocalReplica, now: () => number): Promise<SyncResult> {
  const remote = await provider.pull();

  let { state, meta } = local.read();
  reconcile(state, meta, now());
  const received = applyRemote(state, meta, remote, now());
  const outgoing = pending(state, meta);
  local.write(state, meta);

  if (outgoing.length > 0) await provider.push(outgoing);

  ({ state, meta } = local.read());
  for (const r of outgoing) {
    const key = keyOf(r.kind, r.id);
    const version = versionOf(r);
    if (compareVersions(version, meta.remote[key]) > 0) meta.remote[key] = version;
  }
  meta.lastSyncAt = now();
  local.write(state, meta);
  return { received, sent: outgoing.length };
}

/** Poskytovatel v paměti – pro testy a vývoj. Zápis přepisuje bez podmínky, stejně jako tabulka. */
export function memoryProvider(): SyncProvider & { records: Map<string, SyncRecord>; offline: boolean } {
  const records = new Map<string, SyncRecord>();
  const provider = {
    records,
    offline: false,
    async pull() {
      if (provider.offline) throw new Error('offline');
      return [...records.values()].map((r) => structuredClone(r));
    },
    async push(list: SyncRecord[]) {
      if (provider.offline) throw new Error('offline');
      for (const r of list) records.set(keyOf(r.kind, r.id), structuredClone(r));
    },
  };
  return provider;
}
