import { describe, expect, it } from 'vitest';
import {
  META_KEY,
  BROKEN_KEY,
  KEY,
  V1_KEY,
  addChild,
  createReplica,
  createStore,
  currentIllness,
  deleteChild,
  deleteIllness,
  childEntries,
  emptyState,
  mergeBackup,
  newId,
  type DiaryState,
} from '../diary/store.ts';
import { joinMerging, joinReplacing, memoryProvider, publishTo, syncOnce, type SyncProvider } from './engine.ts';
import { applyRemote, emptyMeta, hashOf, initMeta, keyOf, pending, reconcile, type SyncMeta } from './records.ts';

const T0 = new Date(2026, 11, 14, 4, 0).getTime();

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

/** Simulované zařízení: vlastní localStorage, vlastní hodiny, společný poskytovatel. */
function device(provider: SyncProvider, clock: { t: number }) {
  const storage = memoryStorage();
  const store = createStore(() => storage, () => clock.t);
  const replica = createReplica(storage);
  return {
    storage,
    state: () => store.load(),
    meta: (): SyncMeta => JSON.parse(storage.data.get(META_KEY)!),
    edit(change: (s: DiaryState) => void) {
      const s = store.load();
      change(s);
      store.save(s);
    },
    sync: () => syncOnce(provider, replica, () => clock.t),
  };
}

/** Obsah bez nastavení zařízení a bez ohledu na pořadí. */
function content(s: DiaryState) {
  const byId = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
  return { children: byId(s.children), illnesses: byId(s.illnesses), entries: byId(s.entries) };
}

function addEntry(s: DiaryState, childId: string, at: number, temperatureC: number): string {
  const id = newId();
  s.entries.push({ id, illnessId: currentIllness(s, childId)!.id, at, temperatureC });
  return id;
}

function setup() {
  const provider = memoryProvider();
  const clock = { t: T0 };
  const a = device(provider, clock);
  const b = device(provider, clock);
  let childId = '';
  a.edit((s) => (childId = addChild(s, { name: 'Anička', weightKg: 12.5 }, clock.t).id));
  return { provider, clock, a, b, childId };
}

describe('metadata záznamů', () => {
  it('nový, změněný a smazaný záznam dostane novou verzi, nezměněný ne', () => {
    const s = emptyState();
    const meta = emptyMeta();
    const child = addChild(s, { name: 'A', weightKg: 10 }, T0);
    expect(reconcile(s, meta, T0)).toBe(2); // dítě a jeho první deník
    expect(reconcile(s, meta, T0 + 5)).toBe(0);
    child.weightKg = 11;
    expect(reconcile(s, meta, T0 + 10)).toBe(1);
    expect(meta.records[keyOf('child', child.id)]).toEqual({ updatedAt: T0 + 10, hash: hashOf(child) });
    s.children = [];
    reconcile(s, meta, T0 + 20);
    expect(meta.records[keyOf('child', child.id)]).toEqual({ updatedAt: T0 + 20, deleted: true });
  });

  it('nová verze je vždy novější, i když hodiny jdou pozadu', () => {
    const s = emptyState();
    const meta = emptyMeta();
    const child = addChild(s, { name: 'A', weightKg: 10 }, T0);
    reconcile(s, meta, T0);
    child.name = 'B';
    reconcile(s, meta, T0 - 60_000);
    expect(meta.records[keyOf('child', child.id)]!.updatedAt).toBe(T0 + 1);
  });

  it('data z doby před synchronizací mají verzi 0 a všechna čekají na odeslání', () => {
    const s = emptyState();
    addChild(s, { name: 'A', weightKg: 10 }, T0);
    const meta = initMeta(s);
    expect(Object.values(meta.records).every((r) => r.updatedAt === 0)).toBe(true);
    expect(pending(s, meta)).toHaveLength(2);
  });

  it('otisk nezávisí na pořadí klíčů', () => {
    const e1 = { id: 'e', illnessId: 'i', at: 1, temperatureC: 38 };
    const e2 = { temperatureC: 38, at: 1, illnessId: 'i', id: 'e' };
    expect(hashOf(e1)).toBe(hashOf(e2));
  });

  it('zahodí neplatné záznamy poskytovatele', () => {
    const s = emptyState();
    const meta = emptyMeta();
    const bad = [{ kind: 'nic', id: 'x', updatedAt: 1, data: { id: 'x' } }, { kind: 'child', id: 'y', updatedAt: 1 }];
    expect(applyRemote(s, meta, bad as never, T0)).toBe(0);
    expect(s).toEqual(emptyState());
  });
});

describe('synchronizace dvou zařízení', () => {
  it('druhé zařízení dostane děti, deníky i řádky prvního', async () => {
    const { a, b, clock, childId } = setup();
    a.edit((s) => addEntry(s, childId, clock.t, 38.5));
    expect(await a.sync()).toEqual({ received: 0, sent: 3 });
    expect(await b.sync()).toMatchObject({ received: 3, sent: 0 });
    expect(content(b.state())).toEqual(content(a.state()));
    expect(b.state().activeChildId).toBe(childId);
  });

  it('současné zápisy obou rodičů se sečtou', async () => {
    const { a, b, clock, childId } = setup();
    await a.sync();
    await b.sync();
    clock.t += 60_000;
    a.edit((s) => addEntry(s, childId, clock.t, 38.1));
    b.edit((s) => addEntry(s, childId, clock.t, 38.9));
    await a.sync();
    await b.sync();
    await a.sync();
    expect(a.state().entries).toHaveLength(2);
    expect(content(a.state())).toEqual(content(b.state()));
  });

  it('u stejného řádku vyhraje novější úprava', async () => {
    const { a, b, clock, childId } = setup();
    let id = '';
    a.edit((s) => (id = addEntry(s, childId, clock.t, 38)));
    await a.sync();
    await b.sync();
    clock.t += 1000;
    b.edit((s) => (s.entries.find((e) => e.id === id)!.temperatureC = 39));
    clock.t += 1000;
    a.edit((s) => (s.entries.find((e) => e.id === id)!.temperatureC = 38.5));
    await b.sync();
    await a.sync();
    await b.sync();
    expect(a.state().entries[0]!.temperatureC).toBe(38.5);
    expect(b.state().entries[0]!.temperatureC).toBe(38.5);
  });

  it('při shodném čase úprav dojdou obě zařízení ke stejnému výsledku', async () => {
    const { a, b, clock, childId } = setup();
    let id = '';
    a.edit((s) => (id = addEntry(s, childId, clock.t, 38)));
    await a.sync();
    await b.sync();
    clock.t += 1000;
    a.edit((s) => (s.entries.find((e) => e.id === id)!.temperatureC = 38.2));
    b.edit((s) => (s.entries.find((e) => e.id === id)!.temperatureC = 38.7));
    await a.sync();
    await b.sync();
    await a.sync();
    expect(content(a.state())).toEqual(content(b.state()));
  });

  it('smazání se přenese a záznam se nevrátí', async () => {
    const { a, b, clock, childId } = setup();
    let id = '';
    a.edit((s) => (id = addEntry(s, childId, clock.t, 38)));
    await a.sync();
    await b.sync();
    clock.t += 1000;
    b.edit((s) => (s.entries = s.entries.filter((e) => e.id !== id)));
    await b.sync();
    await a.sync();
    await a.sync();
    expect(a.state().entries).toEqual([]);
    expect(b.state().entries).toEqual([]);
  });

  it('smazaná nemoc se vrátí, když do ní druhý rodič mezitím zapsal dávku', async () => {
    const { a, b, clock, childId } = setup();
    let known = '';
    a.edit((s) => (known = addEntry(s, childId, clock.t, 38)));
    await a.sync();
    await b.sync();
    const illnessId = currentIllness(a.state(), childId)!.id;
    clock.t += 1000;
    a.edit((s) => deleteIllness(s, illnessId, clock.t));
    clock.t += 1000;
    let fresh = '';
    b.edit((s) => (fresh = addEntry(s, childId, clock.t, 39.2)));
    await a.sync();
    await b.sync();
    await a.sync();
    for (const d of [a, b]) {
      const s = d.state();
      expect(s.illnesses.map((i) => i.id)).toContain(illnessId);
      expect(s.entries.map((e) => e.id)).toContain(fresh);
      expect(s.entries.map((e) => e.id)).not.toContain(known);
    }
    expect(content(a.state())).toEqual(content(b.state()));
  });

  it('smazané dítě se vrátí i s nemocí, když mu druhý rodič mezitím zapsal dávku', async () => {
    const { a, b, clock, childId } = setup();
    await a.sync();
    await b.sync();
    clock.t += 1000;
    a.edit((s) => deleteChild(s, childId));
    clock.t += 1000;
    let fresh = '';
    b.edit((s) => (fresh = addEntry(s, childId, clock.t, 39)));
    await a.sync();
    await b.sync();
    await a.sync();
    for (const d of [a, b]) {
      const s = d.state();
      expect(s.children.map((c) => c.id)).toEqual([childId]);
      expect(s.entries.map((e) => e.id)).toEqual([fresh]);
    }
    expect(content(a.state())).toEqual(content(b.state()));
  });

  it('bez sítě se nic neztratí a změny se odešlou příště', async () => {
    const { a, b, provider, clock, childId } = setup();
    await a.sync();
    provider.offline = true;
    a.edit((s) => addEntry(s, childId, clock.t, 38));
    await expect(a.sync()).rejects.toThrow('offline');
    expect(a.state().entries).toHaveLength(1);
    provider.offline = false;
    expect(await a.sync()).toMatchObject({ sent: 1 });
    await b.sync();
    expect(b.state().entries).toHaveLength(1);
  });

  it('zápis během synchronizace se neztratí a odešle se v dalším kole', async () => {
    const { a, provider, clock, childId } = setup();
    const slow: SyncProvider = {
      pull: () => provider.pull(),
      async push(records) {
        a.edit((s) => addEntry(s, childId, clock.t, 37.9));
        await provider.push(records);
      },
    };
    await syncOnce(slow, createReplica(a.storage), () => clock.t);
    expect(a.state().entries).toHaveLength(1);
    expect(await a.sync()).toMatchObject({ sent: 1 });
    expect(provider.records.size).toBe(3);
  });

  it('když starší verze přepíše novější u poskytovatele, novější se odešle znovu', async () => {
    const { a, b, provider, clock, childId } = setup();
    let id = '';
    a.edit((s) => (id = addEntry(s, childId, clock.t, 38)));
    await a.sync();
    await b.sync();
    const older = structuredClone(provider.records.get(keyOf('entry', id))!);
    clock.t += 1000;
    b.edit((s) => (s.entries.find((e) => e.id === id)!.temperatureC = 39));
    await b.sync();
    // Souběžný zápis jiného zařízení vrátil v tabulce starší verzi.
    provider.records.set(keyOf('entry', id), older);
    expect(await b.sync()).toMatchObject({ sent: 1 });
    await a.sync();
    expect(a.state().entries[0]!.temperatureC).toBe(39);
  });
});

describe('úložiště a metadata', () => {
  it('migrace z verze 1 založí metadata s verzí 0', () => {
    const v1 = { version: 1, patients: [{ id: 'a', name: 'A', weightKg: 10 }], entries: [] };
    const storage = memoryStorage({ [V1_KEY]: JSON.stringify(v1) });
    createStore(() => storage, () => T0).load();
    const meta = JSON.parse(storage.data.get(META_KEY)!) as SyncMeta;
    expect(meta.records[keyOf('child', 'a')]).toMatchObject({ updatedAt: 0 });
  });

  it('uložení zapíše změnu do metadat', () => {
    const storage = memoryStorage();
    const store = createStore(() => storage, () => T0);
    const s = store.load();
    const child = addChild(s, { name: 'A', weightKg: 10 }, T0);
    store.save(s);
    const meta = JSON.parse(storage.data.get(META_KEY)!) as SyncMeta;
    expect(meta.records[keyOf('child', child.id)]).toMatchObject({ updatedAt: T0 });
  });
});

describe('připojení ke sdílenému deníku', () => {
  async function shared() {
    const env = setup();
    env.a.edit((s) => addEntry(s, env.childId, env.clock.t, 38.5));
    await env.a.sync();
    let localId = '';
    env.b.edit((s) => {
      localId = addChild(s, { name: ' anička ', weightKg: 12 }, env.clock.t).id;
      addEntry(s, localId, env.clock.t, 39);
      addChild(s, { name: 'Béďa', weightKg: 20 }, env.clock.t);
    });
    return { ...env, localId, replica: createReplica(env.b.storage), now: () => env.clock.t };
  }

  it('přidání spojí stejně pojmenované dítě a nic neztratí', async () => {
    const { a, b, provider, replica, now, childId } = await shared();
    await joinMerging(provider, replica, now);
    await a.sync();
    for (const d of [a, b]) {
      const s = d.state();
      expect(s.children.map((c) => c.name).sort()).toEqual(['Anička', 'Béďa']);
      expect(childEntries(s, childId).map((e) => e.temperatureC).sort()).toEqual([38.5, 39]);
    }
    expect(content(a.state())).toEqual(content(b.state()));
  });

  it('nahrazení převezme jen sdílená data a nic ve sdíleném deníku nesmaže', async () => {
    const { a, b, provider, replica, now } = await shared();
    await joinReplacing(provider, replica, now);
    expect(content(b.state())).toEqual(content(a.state()));
    expect(await b.sync()).toEqual({ received: 0, sent: 0 });
  });

  it('když se stažení nepovede, nahrazení data v telefonu nechá', async () => {
    const { b, provider, replica, now } = await shared();
    const before = content(b.state());
    provider.offline = true;
    await expect(joinReplacing(provider, replica, now)).rejects.toThrow();
    await expect(joinMerging(provider, replica, now)).rejects.toThrow();
    expect(content(b.state())).toEqual(before);
  });

  it('založení odešle všechno kromě dřív smazaných záznamů', async () => {
    const { a, clock, childId } = setup();
    a.edit((s) => addEntry(s, childId, clock.t, 38));
    a.edit((s) => (s.entries = []));
    const fresh = memoryProvider();
    await publishTo(fresh, createReplica(a.storage), () => clock.t);
    expect([...fresh.records.values()].map((r) => r.kind).sort()).toEqual(['child', 'illness']);
  });

  it('záloha jen doplní, co chybí', () => {
    const s = emptyState();
    const child = addChild(s, { name: 'A', weightKg: 10 }, T0);
    const kept = addEntry(s, child.id, T0, 38);
    const backup = structuredClone(s);
    const lost = addEntry(backup, child.id, T0 + 1, 39);
    backup.entries.find((e) => e.id === kept)!.temperatureC = 40;
    addEntry(s, child.id, T0 + 2, 37);
    expect(mergeBackup(s, backup)).toBe(1);
    expect(s.entries).toHaveLength(3);
    expect(s.entries.find((e) => e.id === kept)!.temperatureC).toBe(38);
    expect(s.entries.map((e) => e.id)).toContain(lost);
    expect(mergeBackup(s, backup)).toBe(0);
  });
});

describe('ochrana sdílených dat před zastaralým nebo poškozeným úložištěm', () => {
  it('stránka převezme, co uložila jiná karta', () => {
    const storage = memoryStorage();
    const first = createStore(() => storage, () => T0);
    const second = createStore(() => storage, () => T0);
    first.load();
    expect(first.reload()).toBeUndefined();
    const s = second.load();
    addChild(s, { name: 'A', weightKg: 10 }, T0);
    second.save(s);
    expect(first.reload()?.children).toHaveLength(1);
    expect(first.reload()).toBeUndefined();
    expect(second.reload()).toBeUndefined();
  });

  it.each([
    ['nečitelná', '{nesmysl'],
    ['chybějící', undefined],
  ])('%s data se neodešlou jako smazání a vrátí se ze sdíleného deníku', async (_, raw) => {
    const { a, b, clock, childId } = setup();
    a.edit((s) => addEntry(s, childId, clock.t, 38));
    await a.sync();
    await b.sync();
    if (raw) b.storage.data.set(KEY, raw);
    else b.storage.data.delete(KEY);
    b.edit(() => {});
    if (raw) expect(b.storage.data.get(BROKEN_KEY)).toBe(raw);
    expect(await b.sync()).toMatchObject({ sent: 0 });
    expect(content(b.state())).toEqual(content(a.state()));
  });
});
