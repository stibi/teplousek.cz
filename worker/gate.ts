// Vstupní brána před statickým webem (Cloudflare Workers, run_worker_first).
// Vstupní bod Workeru je worker/index.ts – ten smí exportovat jen handler.
//
// Režimy (proměnná ACCESS_MODE ve wrangler.jsonc):
//   "private"  dovnitř jen s platným klíčem, potom ještě potvrzení zkušebního provozu,
//   "testing"  dovnitř může každý, kdo potvrdí upozornění o zkušebním provozu,
//   "public"   web je otevřený, brána nic nedělá.
// Cokoli jiného (i nenastaveno) se chová jako "private".
//
// Klíč se předává odkazem https://teplousek.cz/?klic=<klíč>; brána ho uloží do cookie
// a odkaz přesměruje na čistou adresu. Platné klíče jsou v secretu ACCESS_KEYS (oddělené
// čárkou nebo novým řádkem), takže každý tester může mít vlastní a lze ho zrušit bez
// dopadu na ostatní. Bez nastavených klíčů se v režimu "private" nedostane dovnitř nikdo.
//
// Potvrzení upozornění se ukládá do cookie na 30 dní. Když se text upozornění podstatně
// změní, zvyšte CONSENT_VERSION – všichni ho pak uvidí znovu.
//
// Brána také počítá zobrazení stránek (worker/stats.ts), ve všech režimech.

import { EVENT_PATH, handleEvent, record, type StatsDataset } from './stats.ts';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  ACCESS_MODE?: string;
  ACCESS_KEYS?: string;
  STATS?: StatsDataset;
}

export const KEY_PARAM = 'klic';
export const COOKIE_NAME = 'teplousek_klic';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 90;

export const CONSENT_COOKIE = 'teplousek_souhlas';
export const CONSENT_VERSION = '1';
export const CONSENT_PATH = '/souhlas';
/** Zásady ochrany soukromí si musí jít přečíst i před potvrzením upozornění. */
export const PRIVACY_PATH = '/soukromi/';
const CONSENT_MAX_AGE = 60 * 60 * 24 * 30;

export function parseKeys(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(/[,\n]/)
    .map((k) => k.trim())
    .filter((k) => k.length >= 16);
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

/** Porovnání v konstantním čase přes otisky, aby z doby odpovědi nešel klíč odhadovat. */
export async function isValidKey(candidate: string | null | undefined, keys: string[]): Promise<boolean> {
  if (!candidate) return false;
  const a = await digest(candidate);
  let valid = false;
  for (const key of keys) {
    const b = await digest(key);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
    if (diff === 0) valid = true;
  }
  return valid;
}

function cookieValue(request: Request, cookie: string): string | null {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === cookie) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Cíl přesměrování smí být jen cesta na tomto webu. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  if (next === CONSENT_PATH || next.startsWith(`${CONSENT_PATH}?`)) return '/';
  return next;
}

const NOINDEX = 'noindex, nofollow';

const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': NOINDEX,
  'Referrer-Policy': 'no-referrer',
};

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<title>${title}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.55;
    font-size: 17px; background: #f5f1e8; color: #263433; }
  main { max-width: 560px; width: 100%; }
  .brand { font-weight: 800; color: #3b7a70; margin: 0 0 4px; }
  h1 { font-size: 1.7rem; line-height: 1.2; margin: 0 0 12px; }
  p { margin: 0 0 16px; }
  ul { margin: 0 0 20px; padding-left: 1.2em; }
  li { margin-bottom: 10px; }
  .card { background: #fffdf9; border-radius: 20px; padding: 20px; margin-bottom: 20px; }
  .card ul { margin-bottom: 0; }
  .small { color: #5f6b69; font-size: 0.88rem; margin-top: 12px; }
  a { color: #3b7a70; }
  label { display: block; font-weight: 700; margin-bottom: 6px; }
  input, button { font: inherit; width: 100%; box-sizing: border-box; min-height: 58px;
    border-radius: 16px; padding: 12px 14px; }
  input { border: 2px solid #ddd6c7; background: #fffdf9; color: inherit; margin-bottom: 12px; }
  button { border: 0; background: #3b7a70; color: #fff; font-weight: 800; font-size: 1.1rem;
    cursor: pointer; }
  .err { background: #f8e5e1; color: #a8483f; border-radius: 14px; padding: 12px 14px; }
  @media (prefers-color-scheme: dark) {
    body { background: #1b2120; color: #e4e9e5; }
    .brand { color: #8fcabb; }
    .card { background: #242b2a; }
    .small { color: #9eaaa6; }
    a { color: #8fcabb; }
    input { background: #242b2a; border-color: #3a4543; }
    button { background: #8fcabb; color: #10211d; }
    .err { background: #402826; color: #f0a097; }
  }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

function lockedPage(wrongKey: boolean): Response {
  const html = page(
    'Teploušek – připravujeme',
    `  <p class="brand">Teploušek</p>
  <h1>Web zatím není veřejný</h1>
  <p>Připravujeme ho. Pokud jste dostali odkaz k vyzkoušení, otevřete ho celý, nebo sem vložte
  přístupový klíč.</p>
  ${wrongKey ? '<p class="err">Tento klíč neplatí. Zkontrolujte prosím, že je odkaz celý.</p>' : ''}
  <form method="get" action="/">
    <label for="klic">Přístupový klíč</label>
    <input id="klic" name="${KEY_PARAM}" autocomplete="off" autocapitalize="none" spellcheck="false" required>
    <button type="submit">Vstoupit</button>
  </form>`,
  );
  return new Response(html, { status: 401, headers: PAGE_HEADERS });
}

/** Upozornění o zkušebním provozu. Tlačítko potvrzení odešle a vrátí návštěvníka na `next`. */
function consentPage(next: string): Response {
  const html = page(
    'Teploušek – zkušební provoz',
    `  <p class="brand">Teploušek</p>
  <h1>Web je ve zkušebním provozu</h1>
  <p>Teprve ho testujeme a jeho obsah zatím neprošel odbornou lékařskou revizí. Než budete
  pokračovat, přečtěte si prosím, co to znamená.</p>
  <div class="card">
    <ul>
      <li>Údaje o dávkování, výpočty i rady mohou obsahovat chyby. Nejsou lékařskou radou
      a nenahrazují lékaře, lékárníka ani příbalový leták léku.</li>
      <li>Každou dávku si před podáním ověřte podle příbalového letáku, nebo u lékaře či
      lékárníka.</li>
      <li>Web používáte dobrovolně a na vlastní odpovědnost. Provozovatel neposkytuje žádnou
      záruku správnosti, úplnosti ani dostupnosti webu a v rozsahu, který připouští zákon,
      neodpovídá za újmu vzniklou jeho použitím.</li>
      <li>Web se může kdykoli změnit nebo vypnout. Deník se ukládá jen ve vašem prohlížeči
      a může se ztratit.</li>
      <li>Při vážných potížích dítěte nečekejte a volejte lékaře. V ohrožení života volejte 155.</li>
    </ul>
  </div>
  <form method="post" action="${CONSENT_PATH}">
    <input type="hidden" name="next" value="${escapeHtml(next)}">
    <button type="submit">Rozumím a chci pokračovat</button>
  </form>
  <p class="small">Stisknutím tlačítka potvrzujete, že jste se s uvedeným seznámili a souhlasíte
  s tím. Potvrzení si tento prohlížeč pamatuje 30 dní pomocí cookie.
  <a href="${PRIVACY_PATH}">Jak zacházíme s údaji</a></p>`,
  );
  return new Response(html, { status: 200, headers: PAGE_HEADERS });
}

function counted(env: Env, event: 'locked' | 'consent_shown' | 'consent_accepted', request: Request, response: Response): Response {
  record(env.STATS, event, request, response);
  return response;
}

export async function handle(request: Request, env: Env): Promise<Response> {
  // Události ze stránky (src/lib/telemetry/) ve všech režimech; obsah webu nevydávají.
  if (new URL(request.url).pathname === EVENT_PATH) return handleEvent(request, env.STATS);

  if (env.ACCESS_MODE === 'public') {
    const response = await env.ASSETS.fetch(request);
    record(env.STATS, 'page', request, response);
    return response;
  }

  const url = new URL(request.url);

  // Vyhledávače nemají neveřejný web procházet vůbec.
  if (url.pathname === '/robots.txt') {
    return new Response('User-agent: *\nDisallow: /\n', {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': NOINDEX },
    });
  }
  // Ikona je vidět i na stránkách brány.
  if (url.pathname === '/favicon.svg') return env.ASSETS.fetch(request);

  if (env.ACCESS_MODE !== 'testing') {
    const keys = parseKeys(env.ACCESS_KEYS);

    // Odkaz s klíčem: uložit do cookie a přesměrovat na adresu bez klíče, aby nezůstal
    // v adresním řádku, historii ani v hlavičce Referer.
    const offered = url.searchParams.get(KEY_PARAM);
    if (offered !== null) {
      if (!(await isValidKey(offered, keys))) return counted(env, 'locked', request, lockedPage(true));
      url.searchParams.delete(KEY_PARAM);
      return new Response(null, {
        status: 302,
        headers: {
          Location: url.pathname + url.search,
          'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(offered)}; Path=/; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }

    if (!(await isValidKey(cookieValue(request, COOKIE_NAME), keys))) {
      return counted(env, 'locked', request, lockedPage(false));
    }
  }

  // Potvrzení upozornění: uložit do cookie a vrátit návštěvníka tam, kam šel.
  if (url.pathname === CONSENT_PATH) {
    if (request.method !== 'POST') {
      return new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
    }
    let next: string | null = null;
    try {
      const value = (await request.formData()).get('next');
      next = typeof value === 'string' ? value : null;
    } catch {
      // bez těla formuláře se jde na úvodní stránku
    }
    return counted(env, 'consent_accepted', request, new Response(null, {
      status: 303,
      headers: {
        Location: safeNext(next),
        'Set-Cookie': `${CONSENT_COOKIE}=${CONSENT_VERSION}; Path=/; Max-Age=${CONSENT_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
        'Cache-Control': 'no-store',
      },
    }));
  }

  // Zásady soukromí a soubory webu (styly, písmo; mají otisk v názvu) jdou i bez potvrzení.
  const beforeConsent = url.pathname === PRIVACY_PATH || url.pathname.startsWith('/_astro/');
  if (!beforeConsent && cookieValue(request, CONSENT_COOKIE) !== CONSENT_VERSION) {
    return counted(env, 'consent_shown', request, consentPage(safeNext(url.pathname + url.search)));
  }

  const response = await env.ASSETS.fetch(request);
  record(env.STATS, 'page', request, response);
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', NOINDEX);
  // Neveřejný obsah nesmí skončit ve sdílené cache.
  headers.set('Cache-Control', 'private, no-cache');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
