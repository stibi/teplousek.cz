// Seznam událostí, které smí stránka hlásit (src/lib/telemetry/track.ts) a brána uložit
// (worker/stats.ts). Brána přijme jen událost z tohoto seznamu, s přesně těmito údaji
// a hodnotami, které projdou kontrolou; cokoli jiného zahodí.
//
// Sem nikdy nepatří nic z deníku ani z kalkulačky, co zadal návštěvník: jména, hmotnost,
// věk, teploty, dávky, časy, poznámky, ani žádný identifikátor návštěvníka nebo zařízení.
// Kdo sem přidá událost, popíše ji i na stránce /soukromi/.

const PRODUCT = /^[a-z0-9-]{1,40}$/;

export const EVENTS = {
  /** Kalkulačka: vybraný přípravek (id z data.ts). */
  calc_product: { product: PRODUCT },
  /** Kalkulačka: zobrazený výsledek pro přípravek. */
  calc_result: { product: PRODUCT, result: ['ok', 'blocked', 'unsuitable'] },
  diary_child_added: {},
  /** Nový řádek deníku: jen co obsahuje, ne hodnoty. */
  diary_entry_added: { kind: ['temperature', 'dose', 'both', 'note'] },
  diary_entry_edited: {},
  diary_illness_started: {},
  diary_printed: {},
  diary_backup_saved: {},
  diary_backup_restored: {},
  /**
   * Chyba JavaScriptu: jen druh chyby (TypeError…), soubor a řádek. Text chyby se neposílá,
   * protože může obsahovat kus zadaných dat (např. obsah obnovovaného souboru).
   */
  js_error: { type: /^[A-Za-z]{1,40}$/, file: /^[\w.-]{1,80}$/, line: /^\d{1,7}$/ },
} as const satisfies Record<string, Record<string, RegExp | readonly string[]>>;

export type EventName = keyof typeof EVENTS;
export type EventProps<N extends EventName> = { [K in keyof (typeof EVENTS)[N]]: string };

export const EVENT_PATH = '/api/e';
/** Větší tělo než tohle žádná platná událost nemá. */
export const MAX_EVENT_BYTES = 512;

const PAGE = /^\/[a-z0-9/-]{0,60}$/;

export interface ValidEvent {
  name: EventName;
  page: string;
  /** Hodnoty v pořadí klíčů z EVENTS. */
  values: string[];
}

/** Ověří událost od prohlížeče: `{ e: název, p: cesta stránky, d: údaje }`. */
export function validateEvent(raw: unknown): ValidEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { e, p, d } = raw as Record<string, unknown>;
  if (typeof e !== 'string' || !Object.hasOwn(EVENTS, e)) return null;
  if (typeof p !== 'string' || !PAGE.test(p)) return null;
  const props = d ?? {};
  if (typeof props !== 'object' || props === null || Array.isArray(props)) return null;
  const name = e as EventName;
  const schema: Record<string, RegExp | readonly string[]> = EVENTS[name];
  const keys = Object.keys(schema);
  const given = props as Record<string, unknown>;
  if (Object.keys(given).length !== keys.length) return null;
  const values: string[] = [];
  for (const key of keys) {
    const value = given[key];
    const rule = schema[key]!;
    if (typeof value !== 'string') return null;
    if (rule instanceof RegExp ? !rule.test(value) : !rule.includes(value)) return null;
    values.push(value);
  }
  return { name, page: p, values };
}
