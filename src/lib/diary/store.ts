import type { SubstanceId } from '../domain/types.ts';

export interface Patient {
  id: string;
  name: string;
  weightKg: number;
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
  patientId: string;
  /** Epoch ms. */
  at: number;
  temperatureC?: number;
  dose?: EntryDose;
  note?: string;
}

export interface DiaryState {
  version: 1;
  patients: Patient[];
  entries: Entry[];
  activePatientId?: string;
}

/**
 * Rozhraní úložiště deníku. V PoC existuje jen implementace nad localStorage;
 * cloudové tabulky (Google Sheets, Office 365) se později připojí za stejné rozhraní.
 */
export interface DiaryStore {
  load(): DiaryState;
  save(state: DiaryState): void;
}

export const emptyState = (): DiaryState => ({ version: 1, patients: [], entries: [] });

const KEY = 'teplousek.denik.v1';

export function parseState(raw: unknown): DiaryState {
  if (typeof raw !== 'object' || raw === null) throw new Error('Neplatný formát dat.');
  const data = raw as Partial<DiaryState>;
  if (data.version !== 1 || !Array.isArray(data.patients) || !Array.isArray(data.entries)) {
    throw new Error('Neznámá verze nebo poškozená data deníku.');
  }
  const patients = data.patients.filter(
    (p): p is Patient =>
      typeof p?.id === 'string' && typeof p.name === 'string' && typeof p.weightKg === 'number',
  );
  const ids = new Set(patients.map((p) => p.id));
  const entries = data.entries.filter(
    (e): e is Entry => typeof e?.id === 'string' && typeof e.at === 'number' && ids.has(e.patientId),
  );
  const activePatientId = ids.has(data.activePatientId ?? '') ? data.activePatientId : patients[0]?.id;
  return { version: 1, patients, entries, activePatientId };
}

export const localStore: DiaryStore = {
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? parseState(JSON.parse(raw)) : emptyState();
    } catch {
      return emptyState();
    }
  },
  save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Úložiště nedostupné (soukromé okno, plná kvóta) – deník funguje jen do zavření stránky.
    }
  },
};

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}
