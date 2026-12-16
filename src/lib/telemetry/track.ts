// Hlášení událostí z prohlížeče bráně (worker/stats.ts). Posílá jen to, co povoluje
// src/lib/telemetry/events.ts, bez identifikátoru návštěvníka; nic neukládá do prohlížeče.
// Selhání se tiše ignoruje – hlášení nesmí nikdy rozbít kalkulačku ani deník.

import { EVENT_PATH, type EventName, type EventProps } from './events.ts';

export function track<N extends EventName>(name: N, ...[props]: {} extends EventProps<N> ? [] : [EventProps<N>]): void {
  if (import.meta.env.DEV) return;
  try {
    const body = JSON.stringify({ e: name, p: location.pathname, d: props ?? {} });
    if (!navigator.sendBeacon?.(EVENT_PATH, body)) {
      void fetch(EVENT_PATH, { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  } catch {
    // hlášení je nepovinné
  }
}

const MAX_ERRORS_PER_PAGE = 5;

/** Soubor skriptu jen jako název z /_astro/; cizí nebo neznámý zdroj jako "other". */
export function errorFile(source: string | undefined): string {
  if (!source) return 'other';
  try {
    const url = new URL(source, location.href);
    if (url.origin !== location.origin) return 'other';
    const name = url.pathname.split('/').pop() ?? '';
    return /^[\w.-]{1,80}$/.test(name) ? name : 'other';
  } catch {
    return 'other';
  }
}

function errorType(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  return /^[A-Za-z]{1,40}$/.test(name) ? name : 'Error';
}

/** Hlásí nezachycené chyby: jen druh, soubor a řádek, nejvýš pár za načtení stránky. */
export function reportErrors(): void {
  const seen = new Set<string>();
  const report = (type: string, file: string, line: number) => {
    const key = `${type}:${file}:${line}`;
    if (seen.has(key) || seen.size >= MAX_ERRORS_PER_PAGE) return;
    seen.add(key);
    track('js_error', { type, file, line: String(Math.max(0, Math.trunc(line) || 0)) });
  };
  addEventListener('error', (event) => {
    if (!(event instanceof ErrorEvent)) return; // nenačtený obrázek apod.
    report(errorType(event.error), errorFile(event.filename), event.lineno);
  });
  addEventListener('unhandledrejection', (event) => report(errorType(event.reason), 'promise', 0));
}
