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
    if (event === 'page') {
      if (request.method !== 'GET' || isPrefetch(request)) return;
      if (!(response.headers.get('Content-Type') ?? '').startsWith('text/html')) return;
      if (response.status !== 200 && response.status !== 404) return;
    }
    const path = response.status === 404 ? '(404)' : new URL(request.url).pathname.slice(0, MAX_PATH);
    const cf = (request as Request & { cf?: { country?: unknown } }).cf;
    const country = typeof cf?.country === 'string' ? cf.country : 'XX';
    stats.writeDataPoint({
      indexes: [event],
      blobs: [
        event,
        path,
        country,
        deviceOf(request.headers.get('User-Agent')),
        sourceOf(request.headers.get('Referer')),
      ],
      doubles: [response.status],
    });
  } catch {
    // statistika je nepovinná
  }
}
