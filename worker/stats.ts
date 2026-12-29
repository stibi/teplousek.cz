// Počítání návštěvnosti v bráně, bez jediného skriptu v prohlížeči.
//
// Za každé zobrazení stránky zapíše jeden řádek do Workers Analytics Engine (dataset
// `teplousek_stats`, binding STATS ve wrangler.jsonc). Neukládá IP adresu, celý User-Agent,
// cookies ani žádný identifikátor návštěvníka, takže jednotlivé lidi nejde rozlišit ani
// sledovat – jen sečíst. Do prohlížeče se nic neukládá a nic se z něj nečte.
//
// Sloupce v Analytics Engine (dotazy: scripts/stats.sh):
//   index1  událost (pro vzorkování)
//   blob1   událost: page | consent_shown | consent_accepted | locked
//   blob2   cesta bez query stringu, u neexistující stránky "(404)"
//   blob3   země podle Cloudflare (dvě písmena), jinak "XX"
//   blob4   zařízení: phone | tablet | desktop | bot
//   blob5   odkud návštěvník přišel: "" uvnitř webu, "(direct)" bez odkazu, jinak jen doména
//   double1 HTTP status
//
// Události ze stránky (POST /api/e, src/lib/telemetry/) jdou do stejného datasetu:
//   blob1   "ui"
//   blob2   cesta stránky, ze které událost přišla
//   blob3   země, blob4 zařízení (jako výše), blob5 prázdný
//   blob6   název události, blob7–blob9 její údaje v pořadí z EVENTS
//   double1 1

import { EVENT_PATH, MAX_EVENT_BYTES, validateEvent } from '../src/lib/telemetry/events.ts';

export { EVENT_PATH };

export interface StatsDataset {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export type StatsEvent = 'page' | 'consent_shown' | 'consent_accepted' | 'locked';

const SITE_HOST = 'teplousek.cz';
const MAX_PATH = 120;

export function deviceOf(userAgent: string | null): 'phone' | 'tablet' | 'desktop' | 'bot' {
  const ua = userAgent ?? '';
  if (ua === '' || /bot|crawl|spider|slurp|curl|wget|python|httpclient|headless|preview|monitor|scan/i.test(ua)) {
    return 'bot';
  }
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return 'phone';
  return 'desktop';
}

/** Jen doména odkazující stránky; přechody uvnitř webu jsou prázdný řetězec. */
export function sourceOf(referer: string | null): string {
  if (!referer) return '(direct)';
  try {
    const host = new URL(referer).hostname.replace(/^www\./, '');
    return host === SITE_HOST ? '' : host.slice(0, 100);
  } catch {
    return '(direct)';
  }
}

/**
 * Adresa, která může být stránkou webu: všechny stránky končí lomítkem (trailingSlash).
 * Skenery zranitelností zkoušejí /wp-login.php, /.env, /config.json apod.; ty nepočítáme.
 */
export function isPagePath(pathname: string): boolean {
  return /^\/(?:[a-z0-9-]+\/)*$/.test(pathname);
}

/** Předběžné načtení prohlížečem (prefetch, prerender) není návštěva. */
function isPrefetch(request: Request): boolean {
  const purpose = request.headers.get('Sec-Purpose') ?? request.headers.get('Purpose') ?? '';
  return /prefetch|prerender/i.test(purpose);
}

/**
 * Zapíše událost. Počítají se jen načtení HTML stránek (ne soubory, přesměrování ani
 * předběžná načtení). Chyba statistiky nikdy nesmí shodit web.
 */
export function record(
  stats: StatsDataset | undefined,
  event: StatsEvent,
  request: Request,
  response: Response,
): void {
  if (!stats) return;
  try {
    if (event === 'consent_shown' || event === 'locked') {
      // Upozornění a zamčenou stránku počítáme jen u adres, které mohou být stránkou webu.
      if (request.method !== 'GET' || isPrefetch(request)) return;
      if (!isPagePath(new URL(request.url).pathname)) return;
    }
    if (event === 'page') {
      if (request.method !== 'GET' || isPrefetch(request)) return;
      if (!(response.headers.get('Content-Type') ?? '').startsWith('text/html')) return;
      if (response.status !== 200 && response.status !== 404) return;
    }
    const path = response.status === 404 ? '(404)' : new URL(request.url).pathname.slice(0, MAX_PATH);
    stats.writeDataPoint({
      indexes: [event],
      blobs: [
        event,
        path,
        countryOf(request),
        deviceOf(request.headers.get('User-Agent')),
        sourceOf(request.headers.get('Referer')),
      ],
      doubles: [response.status],
    });
  } catch {
    // statistika je nepovinná
  }
}

function countryOf(request: Request): string {
  const cf = (request as Request & { cf?: { country?: unknown } }).cf;
  return typeof cf?.country === 'string' ? cf.country : 'XX';
}

const noContent = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Přijme událost ze stránky. Jen POST z tohoto webu, malé tělo a jen událost ze seznamu
 * v src/lib/telemetry/events.ts; ostatní odmítne a nic neuloží.
 */
export async function handleEvent(request: Request, stats: StatsDataset | undefined): Promise<Response> {
  if (request.method !== 'POST') return noContent(405);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return noContent(403);
  let body: string;
  try {
    body = await request.text();
  } catch {
    return noContent(400);
  }
  if (body.length > MAX_EVENT_BYTES) return noContent(413);
  let event;
  try {
    event = validateEvent(JSON.parse(body));
  } catch {
    event = null;
  }
  if (!event) return noContent(400);
  try {
    stats?.writeDataPoint({
      indexes: [event.name],
      blobs: [
        'ui',
        event.page,
        countryOf(request),
        deviceOf(request.headers.get('User-Agent')),
        '',
        event.name,
        ...event.values,
      ],
      doubles: [1],
    });
  } catch {
    // statistika je nepovinná
  }
  return noContent(204);
}
