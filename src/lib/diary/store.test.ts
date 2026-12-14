import { describe, expect, it } from 'vitest';
import {
  KEY,
  V1_KEY,
  addChild,
  ageInMonths,
  childEntries,
  createStore,
  currentIllness,
  deleteChild,
  deleteIllness,
  emptyState,
  illnessEntries,
  illnessSummary,
  illnessesOf,
  isWeightStale,
  looksLikeNewIllness,
  parseState,
  startIllness,
  updateChild,
  type DiaryState,
} from './store.ts';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 14, 4, 0).getTime();

const v1 = {
  version: 1,
  patients: [
    { id: 'a', name: 'Anička', weightKg: 12.5 },
    { id: 'b', name: 'Béďa', weightKg: 20 },
  ],
  entries: [
    { id: 'e1', patientId: 'a', at: NOW - 30 * DAY, temperatureC: 38.6 },
    {
      id: 'e2',
      patientId: 'a',
      at: NOW - 30 * DAY + HOUR,
      dose: { substance: 'paracetamol', productId: 'p1', amount: 7.5, mg: 180 },
      note: 'spala',
    },
    { id: 'e3', patientId: 'a', at: NOW - 2 * HOUR, temperatureC: 39.1 },
    { id: 'orphan', patientId: 'x', at: NOW, temperatureC: 37 },
  ],
  activePatientId: 'b',
};

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe('migrace z verze 1', () => {
  it('zachová děti, váhy, řádky i vybrané dítě', () => {
    const s = parseState(v1, NOW);
    expect(s.version).toBe(2);
    expect(s.children.map((c) => [c.id, c.name, c.weightKg])).toEqual([
      ['a', 'Anička', 12.5],
      ['b', 'Béďa', 20],
    ]);
    expect(s.activeChildId).toBe('b');
    // Každé dítě má právě jeden deník, všechny jeho řádky jsou v něm.
    expect(illnessesOf(s, 'a')).toHaveLength(1);
    expect(illnessesOf(s, 'b')).toHaveLength(1);
    const a = illnessEntries(s, currentIllness(s, 'a')!.id);
    expect(a.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(a[1]).toMatchObject({
      dose: { substance: 'paracetamol', productId: 'p1', amount: 7.5, mg: 180 },
      note: 'spala',
    });
    expect(a[0]!.temperatureC).toBe(38.6);
  });

  it('vynechá řádky dítěte, které neexistuje', () => {
    const s = parseState(v1, NOW);
    expect(s.entries.map((e) => e.id)).not.toContain('orphan');
  });

  it('začátek deníku a datum vážení odvodí z prvního záznamu', () => {
    const s = parseState(v1, NOW);
    expect(currentIllness(s, 'a')!.startedAt).toBe(NOW - 30 * DAY);
    expect(s.children[0]!.weightUpdatedAt).toBe(NOW - 30 * DAY);
    expect(s.children[1]!.weightUpdatedAt).toBe(NOW);
  });

  it('úložiště převede starý klíč na nový a starý nechá jako zálohu', () => {
    const storage = memoryStorage({ [V1_KEY]: JSON.stringify(v1) });
    const state = createStore(() => storage).load();
    expect(state.children).toHaveLength(2);
    expect(storage.data.get(V1_KEY)).toBe(JSON.stringify(v1));
    expect(JSON.parse(storage.data.get(KEY)!).version).toBe(2);
  });
});

describe('úložiště', () => {
  it('nový klíč má přednost a uložená data se načtou beze ztráty', () => {
    const storage = memoryStorage({ [V1_KEY]: JSON.stringify(v1) });
    const store = createStore(() => storage);
    const state = emptyState();
    addChild(state, { name: 'Cyril', weightKg: 9, birthDate: '2025-06-01' }, NOW);
    store.save(state);
    expect(store.load()).toEqual(state);
  });

  it('poškozená nebo chybějící data vrátí prázdný deník', () => {
    expect(createStore(() => memoryStorage({ [KEY]: '{nesmysl' })).load()).toEqual(emptyState());
    expect(createStore(() => memoryStorage()).load()).toEqual(emptyState());
    expect(createStore(() => undefined).load()).toEqual(emptyState());
  });

  it('záloha ve verzi 2 projde exportem a importem beze změny', () => {
    const state = parseState(v1, NOW);
    startIllness(state, 'a', NOW);
    expect(parseState(JSON.parse(JSON.stringify(state)), NOW)).toEqual(state);
  });

  it('odmítne neznámou verzi', () => {
    expect(() => parseState({ version: 3 }, NOW)).toThrow();
    expect(() => parseState(null, NOW)).toThrow();
    expect(() => parseState({ version: 2, children: [] }, NOW)).toThrow();
  });

  it('ve verzi 2 zahodí řádky bez deníku a neplatné datum narození', () => {
    const s = parseState(
      {
        version: 2,
        children: [{ id: 'a', name: 'A', weightKg: 10, weightUpdatedAt: NOW, birthDate: '2025-02-30' }],
        illnesses: [{ id: 'i', childId: 'a', startedAt: NOW }],
        entries: [
          { id: 'ok', illnessId: 'i', at: NOW },
          { id: 'lost', illnessId: 'nope', at: NOW },
        ],
      },
      NOW,
    );
    expect(s.entries.map((e) => e.id)).toEqual(['ok']);
    expect(s.children[0]!.birthDate).toBeUndefined();
  });
});

describe('děti a deníky', () => {
  function sample(): DiaryState {
    return parseState(v1, NOW);
  }

  it('nové dítě dostane prázdný deník a stane se vybraným', () => {
    const s = sample();
    const c = addChild(s, { name: 'Cyril', weightKg: 9 }, NOW);
    expect(s.activeChildId).toBe(c.id);
    expect(illnessesOf(s, c.id)).toHaveLength(1);
  });

  it('nová nemoc je aktuálním deníkem, starší zůstanou k prohlížení', () => {
    const s = sample();
    const old = currentIllness(s, 'a')!;
    const fresh = startIllness(s, 'a', NOW);
    expect(currentIllness(s, 'a')!.id).toBe(fresh.id);
    expect(illnessesOf(s, 'a').map((i) => i.id)).toEqual([fresh.id, old.id]);
    expect(illnessEntries(s, fresh.id)).toEqual([]);
    expect(illnessSummary(s, old)).toMatchObject({ count: 3, from: NOW - 30 * DAY, to: NOW - 2 * HOUR });
  });

  it('prázdný aktuální deník se při další nové nemoci znovu použije', () => {
    const s = sample();
    const first = startIllness(s, 'a', NOW);
    const second = startIllness(s, 'a', NOW + HOUR);
    expect(second.id).toBe(first.id);
    expect(illnessesOf(s, 'a')).toHaveLength(2);
  });

  it('dávky pro hlídání odstupů se berou ze všech deníků dítěte', () => {
    const s = sample();
    const fresh = startIllness(s, 'a', NOW);
    s.entries.push({ id: 'n1', illnessId: fresh.id, at: NOW, temperatureC: 38 });
    expect(childEntries(s, 'a').map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'n1']);
    expect(childEntries(s, 'b')).toEqual([]);
  });

  it('smazání posledního deníku nechá dítěti nový prázdný', () => {
    const s = sample();
    const only = currentIllness(s, 'a')!;
    deleteIllness(s, only.id, NOW);
    expect(s.entries.some((e) => e.illnessId === only.id)).toBe(false);
    expect(illnessesOf(s, 'a')).toHaveLength(1);
    expect(currentIllness(s, 'a')!.id).not.toBe(only.id);
  });

  it('smazání dítěte odstraní jeho deníky i řádky', () => {
    const s = sample();
    deleteChild(s, 'b');
    deleteChild(s, 'a');
    expect(s).toEqual({ ...emptyState(), activeChildId: undefined });
  });

  it('změna váhy posune datum vážení, změna jména ne', () => {
    const s = sample();
    updateChild(s, 'a', { name: 'Anna', weightKg: 12.5 }, NOW);
    expect(s.children[0]!.weightUpdatedAt).toBe(NOW - 30 * DAY);
    updateChild(s, 'a', { name: 'Anna', weightKg: 13, birthDate: '2024-01-15' }, NOW);
    expect(s.children[0]).toMatchObject({ name: 'Anna', weightKg: 13, weightUpdatedAt: NOW, birthDate: '2024-01-15' });
  });

  it('nabídne novou nemoc, až když je poslední záznam starší než pár dní', () => {
    const s = sample();
    expect(looksLikeNewIllness(s, 'a', NOW)).toBe(false);
    expect(looksLikeNewIllness(s, 'a', NOW + 4 * DAY)).toBe(true);
    expect(looksLikeNewIllness(s, 'b', NOW + 40 * DAY)).toBe(false);
  });
});

describe('věk a váha', () => {
  it('počítá celé měsíce věku', () => {
    expect(ageInMonths('2026-09-14', NOW)).toBe(3);
    expect(ageInMonths('2026-09-15', NOW)).toBe(2);
    expect(ageInMonths('2024-12-14', NOW)).toBe(24);
    expect(ageInMonths('2027-01-01', NOW)).toBe(0);
  });

  it('váhu starší než 90 dní označí k ověření', () => {
    const child = { id: 'a', name: 'A', weightKg: 10, weightUpdatedAt: NOW - 91 * DAY };
    expect(isWeightStale(child, NOW)).toBe(true);
    expect(isWeightStale({ ...child, weightUpdatedAt: NOW - 30 * DAY }, NOW)).toBe(false);
  });
});
