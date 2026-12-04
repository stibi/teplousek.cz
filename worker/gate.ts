// Vstupní brána před statickým webem (Cloudflare Workers, run_worker_first).
// Vstupní bod Workeru je worker/index.ts – ten smí exportovat jen handler.
//
// Dokud web není veřejný (ACCESS_MODE != "public"), pustí dál jen návštěvníka s platným
// klíčem. Klíč se předává odkazem https://teplousek.cz/?klic=<klíč>; brána ho uloží do
// cookie a odkaz přesměruje na čistou adresu. Platné klíče jsou v secretu ACCESS_KEYS
// (oddělené čárkou nebo novým řádkem), takže každý tester může mít vlastní a lze ho
// zrušit bez dopadu na ostatní. Bez nastavených klíčů se nedostane dovnitř nikdo.

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** "public" web otevře všem; cokoli jiného (i nenastaveno) znamená zamčeno. */
  ACCESS_MODE?: string;
  ACCESS_KEYS?: string;
}

export const KEY_PARAM = 'klic';
export const COOKIE_NAME = 'teplousek_klic';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 90;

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

function cookieValue(request: Request): string | null {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE_NAME) return decodeURIComponent(rest.join('='));
  }
  return null;
}

const NOINDEX = 'noindex, nofollow';

function lockedPage(wrongKey: boolean): Response {
  const html = `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Teploušek – připravujeme</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.5;
    background: #f5f1e8; color: #263433; }
  main { max-width: 420px; width: 100%; }
  h1 { font-size: 1.8rem; margin: 0 0 8px; color: #3b7a70; }
  p { margin: 0 0 16px; }
  label { display: block; font-weight: 700; margin-bottom: 6px; }
  input, button { font: inherit; width: 100%; box-sizing: border-box; min-height: 54px;
    border-radius: 14px; padding: 12px 14px; }
  input { border: 2px solid #ddd6c7; background: #fffdf9; color: inherit; margin-bottom: 12px; }
  button { border: 0; background: #3b7a70; color: #fff; font-weight: 800; cursor: pointer; }
  .err { background: #f8e5e1; color: #a8483f; border-radius: 14px; padding: 12px 14px; }
  @media (prefers-color-scheme: dark) {
    body { background: #1b2120; color: #e4e9e5; }
    h1 { color: #8fcabb; }
    input { background: #242b2a; border-color: #3a4543; }
    button { background: #8fcabb; color: #10211d; }
    .err { background: #402826; color: #f0a097; }
  }
</style>
</head>
<body>
<main>
  <h1>Teploušek</h1>
  <p>Web zatím připravujeme a není veřejný. Pokud jste dostali odkaz k vyzkoušení, otevřete ho
  celý, nebo sem vložte přístupový klíč.</p>
  ${wrongKey ? '<p class="err">Tento klíč neplatí. Zkontrolujte prosím, že je odkaz celý.</p>' : ''}
  <form method="get" action="/">
    <label for="klic">Přístupový klíč</label>
    <input id="klic" name="${KEY_PARAM}" autocomplete="off" autocapitalize="none" spellcheck="false" required>
    <button type="submit">Vstoupit</button>
  </form>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': NOINDEX,
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export async function handle(request: Request, env: Env): Promise<Response> {
  if (env.ACCESS_MODE === 'public') return env.ASSETS.fetch(request);

  const url = new URL(request.url);

  // Vyhledávače nemají zamčený web procházet vůbec.
  if (url.pathname === '/robots.txt') {
    return new Response('User-agent: *\nDisallow: /\n', {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': NOINDEX },
    });
  }

  const keys = parseKeys(env.ACCESS_KEYS);

  // Odkaz s klíčem: uložit do cookie a přesměrovat na adresu bez klíče, aby nezůstal
  // v adresním řádku, historii ani v hlavičce Referer.
  const offered = url.searchParams.get(KEY_PARAM);
  if (offered !== null) {
    if (!(await isValidKey(offered, keys))) return lockedPage(true);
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

  if (!(await isValidKey(cookieValue(request), keys))) return lockedPage(false);

  const response = await env.ASSETS.fetch(request);
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', NOINDEX);
  // Zamčený obsah nesmí skončit ve sdílené cache.
  headers.set('Cache-Control', 'private, no-cache');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
