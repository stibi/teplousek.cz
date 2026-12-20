/**
 * Sdílený deník v tabulce Google. Tři listy (děti, nemoci, záznamy), co řádek, to záznam.
 *
 * Viditelné sloupce jsou jen pro čtení člověkem. Aplikace čte výhradně poslední, skrytý
 * sloupec, kde je celý `SyncRecord` jako JSON – ruční úpravy viditelných buněk proto nic
 * nerozbijí ani nezmění. Smazaný záznam nechá prázdný řádek s náhrobkem ve skrytém sloupci.
 */
import type { Child, Entry, Illness } from '../../diary/store.ts';
import { SUBSTANCES, productById, substanceById } from '../../domain/data.ts';
import { formatNumber } from '../../domain/dose.ts';
import { amountLabel } from '../../format.ts';
import type { SyncProvider } from '../engine.ts';
import { SyncError } from '../errors.ts';
import { compareVersions, keyOf, versionOf, type RecordKind, type SyncRecord } from '../records.ts';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
/** Záhlaví skrytého sloupce; podle něj poznáme svou tabulku a verzi formátu. */
export const MARKER = 'teplousek:1';

interface Column {
  title: string;
  width: number;
}
interface Layout {
  kind: RecordKind;
  sheetId: number;
  title: string;
  columns: Column[];
}

export const LAYOUTS: readonly Layout[] = [
  {
    kind: 'entry',
    sheetId: 3,
    title: 'Záznamy',
    columns: [
      { title: 'Dítě', width: 110 },
      { title: 'Datum a čas', width: 140 },
      { title: 'Teplota (°C)', width: 100 },
      { title: 'Lék', width: 180 },
      { title: 'Dávka', width: 100 },
      { title: 'Poznámka', width: 240 },
    ],
  },
  {
    kind: 'illness',
    sheetId: 2,
    title: 'Nemoci',
    columns: [
      { title: 'Dítě', width: 110 },
      { title: 'Začátek', width: 140 },
    ],
  },
  {
    kind: 'child',
    sheetId: 1,
    title: 'Děti',
    columns: [
      { title: 'Jméno', width: 110 },
      { title: 'Váha (kg)', width: 100 },
      { title: 'Datum narození', width: 130 },
    ],
  },
];

const layoutOf = (kind: RecordKind): Layout => LAYOUTS.find((l) => l.kind === kind)!;

// --- Buňky ------------------------------------------------------------------

interface Cell {
  userEnteredValue?: { stringValue: string } | { numberValue: number };
  userEnteredFormat?: { numberFormat: { type: string; pattern: string } };
}

// Hodnoty se posílají s typem, takže text začínající „=“ zůstane textem, ne vzorcem.
const text = (value: string | undefined): Cell => (value ? { userEnteredValue: { stringValue: value } } : {});
const number = (value: number | undefined): Cell =>
  value === undefined ? {} : { userEnteredValue: { numberValue: value } };

/** Datum a čas jako číslo, které tabulka zobrazí v místním čase zařízení. */
function dateTime(at: number): Cell {
  const local = at - new Date(at).getTimezoneOffset() * 60_000;
  return {
    userEnteredValue: { numberValue: local / 86_400_000 + 25_569 },
    userEnteredFormat: { numberFormat: { type: 'DATE_TIME', pattern: 'd. m. yyyy h:mm' } },
  };
}

function birthDate(value: string | undefined): Cell {
  if (!value) return {};
  const [y, m, d] = value.split('-').map(Number);
  return text(`${d}. ${m}. ${y}`);
}

function readableCells(record: SyncRecord, lookup: (kind: RecordKind, id: string) => SyncRecord | undefined): Cell[] {
  if (record.deleted || !record.data) return layoutOf(record.kind).columns.map(() => ({}));
  const childName = (id: string | undefined) =>
    text((lookup('child', id ?? '')?.data as Child | undefined)?.name);
  if (record.kind === 'child') {
    const c = record.data as Child;
    return [text(c.name), number(c.weightKg), birthDate(c.birthDate)];
  }
  if (record.kind === 'illness') {
    const i = record.data as Illness;
    return [childName(i.childId), dateTime(i.startedAt)];
  }
  const e = record.data as Entry;
  const illness = lookup('illness', e.illnessId)?.data as Illness | undefined;
  const product = e.dose ? productById(e.dose.productId) : undefined;
  return [
    childName(illness?.childId),
    dateTime(e.at),
    number(e.temperatureC),
    text(e.dose && (product?.name ?? substanceById(e.dose.substance).name)),
    text(e.dose && (product ? amountLabel(product, e.dose.amount) : `${formatNumber(e.dose.mg, 0)} mg`)),
    text(e.note),
  ];
}

// --- Čtení záznamu ----------------------------------------------------------

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function hasValidData(kind: RecordKind, data: Record<string, unknown>): boolean {
  if (kind === 'child') {
    return typeof data.name === 'string' && isNumber(data.weightKg) && isNumber(data.weightUpdatedAt);
  }
  if (kind === 'illness') return typeof data.childId === 'string' && isNumber(data.startedAt);
  const dose = data.dose as Record<string, unknown> | undefined;
  return (
    typeof data.illnessId === 'string' &&
    isNumber(data.at) &&
    (data.temperatureC === undefined || isNumber(data.temperatureC)) &&
    (dose === undefined ||
      (typeof dose === 'object' &&
        dose !== null &&
        SUBSTANCES.some((s) => s.id === dose.substance) &&
        typeof dose.productId === 'string' &&
        isNumber(dose.amount) &&
        isNumber(dose.mg)))
  );
}

/** Záznam ze skryté buňky; undefined, když je prázdná nebo poškozená. */
export function decodeRecord(kind: RecordKind, cell: unknown): SyncRecord | undefined {
  if (typeof cell !== 'string' || cell === '') return undefined;
  try {
    const r = JSON.parse(cell);
    if (r?.kind !== kind || typeof r.id !== 'string' || !isNumber(r.updatedAt)) return undefined;
    if (r.deleted === true) return { kind, id: r.id, updatedAt: r.updatedAt, deleted: true };
    if (typeof r.data !== 'object' || r.data === null || r.data.id !== r.id) return undefined;
    if (!hasValidData(kind, r.data)) return undefined;
    return { kind, id: r.id, updatedAt: r.updatedAt, data: r.data };
  } catch {
    return undefined;
  }
}

// --- Volání API -------------------------------------------------------------

export interface SheetsAccess {
  /** Platný přístupový token, nebo undefined. */
  token(): string | undefined;
  fetch?: typeof fetch;
}

async function call(access: SheetsAccess, path: string, body: unknown): Promise<any> {
  const token = access.token();
  if (!token) throw new SyncError('login');
  let response: Response;
  try {
    response = await (access.fetch ?? fetch)(`${API}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return await response.json();
  } catch {
    throw new SyncError('offline');
  }
  const { status } = response;
  if (status === 401) throw new SyncError('login');
  if (status === 403 || status === 404) throw new SyncError('access', String(status));
  // Chybějící list: tabulku nezaložila tato aplikace, nebo ji někdo přestavěl.
  if (status === 400) throw new SyncError('format', String(status));
  throw new SyncError('service', String(status));
}

/** Založí v Google účtu uživatele prázdný sdílený deník. */
export async function createSpreadsheet(access: SheetsAccess): Promise<{ id: string; url: string }> {
  const created = await call(access, '', {
    properties: { title: 'Teploušek – deník', locale: 'cs_CZ', timeZone: 'Europe/Prague' },
    sheets: LAYOUTS.map((l) => ({
      properties: {
        sheetId: l.sheetId,
        title: l.title,
        gridProperties: { rowCount: 1000, columnCount: l.columns.length + 1, frozenRowCount: 1 },
      },
      data: [
        {
          rowData: [
            {
              values: [...l.columns.map((c) => c.title), MARKER].map((title) => ({
                ...text(title),
                userEnteredFormat: { textFormat: { bold: true } },
              })),
            },
          ],
          columnMetadata: [...l.columns.map((c) => ({ pixelSize: c.width })), { hiddenByUser: true }],
        },
      ],
      protectedRanges: [
        {
          range: { sheetId: l.sheetId },
          description: 'Zapisuje jen Teploušek. Ruční úpravy se v aplikaci neprojeví.',
          warningOnly: true,
        },
      ],
    })),
  });
  return { id: created.spreadsheetId, url: created.spreadsheetUrl };
}

export function sheetsProvider(spreadsheetId: string, access: SheetsAccess): SyncProvider {
  const path = `/${encodeURIComponent(spreadsheetId)}`;
  /** Záznamy z posledního stažení a řádky, na kterých leží. Řádky aplikace nikdy nemaže. */
  let known = new Map<string, { record: SyncRecord; row: number }>();

  return {
    async pull() {
      const response = await call(access, `${path}/values:batchGetByDataFilter`, {
        dataFilters: LAYOUTS.map((l) => ({
          gridRange: {
            sheetId: l.sheetId,
            startRowIndex: 0,
            startColumnIndex: l.columns.length,
            endColumnIndex: l.columns.length + 1,
          },
        })),
        majorDimension: 'ROWS',
        valueRenderOption: 'UNFORMATTED_VALUE',
      });
      const found = new Map<string, { record: SyncRecord; row: number }>();
      for (const l of LAYOUTS) {
        const match = response.valueRanges?.find((v: any) =>
          v.dataFilters?.some((f: any) => f.gridRange?.sheetId === l.sheetId),
        );
        const rows: unknown[][] = match?.valueRange?.values ?? [];
        if (rows[0]?.[0] !== MARKER) throw new SyncError('format');
        rows.forEach((cells, row) => {
          if (row === 0) return;
          const record = decodeRecord(l.kind, cells[0]);
          if (!record) return;
          const key = keyOf(record.kind, record.id);
          // Opakované odeslání po výpadku může řádek zdvojit; platí novější verze.
          const other = found.get(key)?.record;
          if (compareVersions(versionOf(record), other && versionOf(other)) > 0) found.set(key, { record, row });
        });
      }
      known = found;
      return [...found.values()].map((f) => f.record);
    },

    async push(records) {
      const outgoing = new Map(records.map((r) => [keyOf(r.kind, r.id), r]));
      const lookup = (kind: RecordKind, id: string) => {
        const key = keyOf(kind, id);
        return outgoing.get(key) ?? known.get(key)?.record;
      };
      const requests: unknown[] = [];
      for (const l of LAYOUTS) {
        const appended: unknown[] = [];
        for (const record of records) {
          if (record.kind !== l.kind) continue;
          const values = [...readableCells(record, lookup), text(JSON.stringify(record))];
          const row = known.get(keyOf(record.kind, record.id))?.row;
          if (row === undefined) appended.push({ values });
          else {
            requests.push({
              updateCells: {
                start: { sheetId: l.sheetId, rowIndex: row, columnIndex: 0 },
                rows: [{ values }],
                fields: 'userEnteredValue,userEnteredFormat.numberFormat',
              },
            });
          }
        }
        if (appended.length > 0) {
          requests.push({
            appendCells: {
              sheetId: l.sheetId,
              rows: appended,
              fields: 'userEnteredValue,userEnteredFormat.numberFormat',
            },
          });
        }
      }
      // Jedno volání: buď se zapíše všechno, nebo nic.
      if (requests.length > 0) await call(access, `${path}:batchUpdate`, { requests });
    },
  };
}
