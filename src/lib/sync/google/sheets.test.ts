import { describe, expect, it } from 'vitest';
import { FakeSheets } from './fake-sheets.ts';
import { createSpreadsheet, decodeRecord, sheetsProvider } from './sheets.ts';
import type { SyncRecord } from '../records.ts';

const T = new Date(2026, 11, 14, 4, 0).getTime();
const child: SyncRecord = {
  kind: 'child',
  id: 'c',
  updatedAt: T,
  data: { id: 'c', name: 'Anička', weightKg: 12.5, weightUpdatedAt: T, birthDate: '2024-03-05' },
};
const illness: SyncRecord = { kind: 'illness', id: 'i', updatedAt: T, data: { id: 'i', childId: 'c', startedAt: T } };
const entry: SyncRecord = {
  kind: 'entry',
  id: 'e',
  updatedAt: T,
  data: {
    id: 'e',
    illnessId: 'i',
    at: T,
    temperatureC: 38.6,
    dose: { substance: 'paracetamol', productId: 'paralen-sus', amount: 7.5, mg: 180 },
    note: '=1+1',
  },
};

async function setup() {
  const sheets = new FakeSheets();
  const access = { token: (): string | undefined => 'token', fetch: sheets.fetch };
  const { id } = await createSpreadsheet(access);
  return { sheets, access, id, provider: sheetsProvider(id, access) };
}
const sorted = (list: SyncRecord[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));

describe('tabulka Google', () => {
  it('nová tabulka je prázdná a záznamy projdou beze změny', async () => {
    const { provider } = await setup();
    expect(await provider.pull()).toEqual([]);
    await provider.push([entry, illness, child]);
    expect(sorted(await provider.pull())).toEqual(sorted([entry, illness, child]));
  });

  it('řádky jsou čitelné a text se nezapíše jako vzorec', async () => {
    const { provider, sheets, id } = await setup();
    await provider.push([entry, illness, child]);
    const [row] = sheets.visible(id, 3);
    expect(row![0]).toBe('Anička');
    expect(row![2]).toBe(38.6);
    expect(row![4]).toBe('7,5 ml');
    expect(row![5]).toBe('=1+1');
    // Sériové číslo tabulky: 14. 12. 2026 je den 46370, 4:00 je šestina dne.
    expect(row![1]).toBeCloseTo(46370 + 4 / 24, 6);
    expect(sheets.visible(id, 1)[0]).toEqual(['Anička', 12.5, '5. 3. 2024']);
  });

  it('změna přepíše svůj řádek, smazání ho vyprázdní', async () => {
    const { provider, sheets, id } = await setup();
    await provider.push([entry, illness, child]);
    await provider.pull();
    const changed = { ...entry, updatedAt: T + 1, data: { ...entry.data!, temperatureC: 39 } } as SyncRecord;
    await provider.push([changed]);
    expect(sheets.visible(id, 3)).toHaveLength(1);
    // Jméno dítěte se doplní i tehdy, když se dítě samo neposílá.
    expect(sheets.visible(id, 3)[0]!.slice(0, 1)).toEqual(['Anička']);
    expect(await provider.pull()).toContainEqual(changed);

    const gone: SyncRecord = { kind: 'entry', id: 'e', updatedAt: T + 2, deleted: true };
    await provider.push([gone]);
    expect(sheets.visible(id, 3)[0]!.every((v) => v === undefined)).toBe(true);
    expect(await provider.pull()).toContainEqual(gone);
  });

  it('ze zdvojených řádků platí novější verze', async () => {
    const { provider } = await setup();
    const newer = { ...child, updatedAt: T + 5 };
    await provider.push([newer]);
    await provider.push([child]);
    expect(await provider.pull()).toEqual([newer]);
  });

  it('poškozené buňky přeskočí', () => {
    expect(decodeRecord('child', '{nesmysl')).toBeUndefined();
    expect(decodeRecord('child', JSON.stringify(entry))).toBeUndefined();
    expect(decodeRecord('entry', JSON.stringify({ ...entry, data: { id: 'e' } }))).toBeUndefined();
    expect(decodeRecord('entry', JSON.stringify(entry))).toEqual(entry);
  });

  it('rozliší důvod selhání', async () => {
    const { provider, sheets, access } = await setup();
    const kinds = [
      [401, 'login'],
      [403, 'access'],
      [404, 'access'],
      [400, 'format'],
      [429, 'service'],
      [500, 'service'],
    ] as const;
    for (const [status, kind] of kinds) {
      sheets.failWith = status;
      await expect(provider.pull()).rejects.toMatchObject({ kind });
    }
    const down = { ...access, fetch: () => Promise.reject(new TypeError('network')) };
    await expect(sheetsProvider('x', down).pull()).rejects.toMatchObject({ kind: 'offline' });
    await expect(sheetsProvider('x', { token: () => undefined }).pull()).rejects.toMatchObject({ kind: 'login' });
  });

  it('cizí tabulku odmítne', async () => {
    const { provider, sheets, id } = await setup();
    sheets.files.get(id)!.set(1, [[{ userEnteredValue: { stringValue: 'Rozpočet' } }]]);
    await expect(provider.pull()).rejects.toMatchObject({ kind: 'format' });
  });
});
