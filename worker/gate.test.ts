import { describe, expect, it } from 'vitest';
import { CONSENT_COOKIE, CONSENT_VERSION, COOKIE_NAME, handle, parseKeys, safeNext, type Env } from './gate.ts';

const KEY_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const KEY_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const env = (over: Partial<Env> = {}): Env => ({
  ASSETS: { fetch: async () => new Response('SITE', { headers: { 'Content-Type': 'text/html' } }) },
  ACCESS_KEYS: `${KEY_A}, ${KEY_B}`,
  ...over,
});
const get = (path: string, cookie?: string) =>
  new Request(`https://teplousek.cz${path}`, { headers: cookie ? { Cookie: cookie } : {} });

const CONSENT = `${CONSENT_COOKIE}=${CONSENT_VERSION}`;
const consent = (next: string) =>
  new Request('https://teplousek.cz/souhlas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ next }).toString(),
  });

describe('přístupová brána', () => {
  it('bez klíče ukáže zamčenou stránku a nepustí k obsahu', async () => {
    const res = await handle(get('/'), env());
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain('SITE');
    expect(res.headers.get('X-Robots-Tag')).toContain('noindex');
  });

  it('platný klíč v odkazu uloží do cookie a přesměruje na čistou adresu', async () => {
    const res = await handle(get(`/denik/?klic=${KEY_B}&lek=paralen-sus`), env());
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/denik/?lek=paralen-sus');
    const cookie = res.headers.get('Set-Cookie')!;
    expect(cookie).toContain(`${COOKIE_NAME}=${KEY_B}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
  });

  it('s platným klíčem a potvrzením pustí k obsahu a označí ho noindex', async () => {
    const res = await handle(get('/denik/', `x=1; ${COOKIE_NAME}=${KEY_A}; ${CONSENT}`), env());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('SITE');
    expect(res.headers.get('X-Robots-Tag')).toContain('noindex');
    expect(res.headers.get('Cache-Control')).toContain('private');
  });

  it('neplatný klíč odmítne, v odkazu i v cookie', async () => {
    expect((await handle(get('/?klic=spatny-klic-spatny-klic'), env())).status).toBe(401);
    expect((await handle(get('/', `${COOKIE_NAME}=spatny-klic-spatny-klic`), env())).status).toBe(401);
  });

  it('zrušený klíč přestane platit', async () => {
    const res = await handle(get('/', `${COOKIE_NAME}=${KEY_A}`), env({ ACCESS_KEYS: KEY_B }));
    expect(res.status).toBe(401);
  });

  it('bez nastavených klíčů nepustí nikoho (ani prázdný nebo krátký klíč)', async () => {
    expect((await handle(get('/'), env({ ACCESS_KEYS: undefined }))).status).toBe(401);
    expect((await handle(get('/?klic='), env({ ACCESS_KEYS: '' }))).status).toBe(401);
    expect((await handle(get('/?klic=kratky'), env({ ACCESS_KEYS: 'kratky' }))).status).toBe(401);
  });

  it('zamčený web zakáže roboty', async () => {
    const res = await handle(get('/robots.txt'), env());
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Disallow: /');
  });

  it('ve veřejném režimu pustí každého bez zásahu', async () => {
    const res = await handle(get('/'), env({ ACCESS_MODE: 'public', ACCESS_KEYS: undefined }));
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });

  it('parseKeys bere čárky i řádky a zahodí krátké klíče', () => {
    expect(parseKeys(`${KEY_A}\n ${KEY_B} ,short,,`)).toEqual([KEY_A, KEY_B]);
  });

  it('s platným klíčem, ale bez potvrzení ukáže upozornění', async () => {
    const res = await handle(get('/denik/', `${COOKIE_NAME}=${KEY_A}`), env());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('zkušebním provozu');
    expect(html).not.toContain('SITE');
  });

  it('potvrzení nejde odeslat bez klíče', async () => {
    const res = await handle(consent('/'), env());
    expect(res.status).toBe(401);
    expect(res.headers.get('Set-Cookie')).toBeNull();
  });
});

describe('zkušební provoz', () => {
  const testing = () => env({ ACCESS_MODE: 'testing', ACCESS_KEYS: undefined });

  it('bez potvrzení ukáže upozornění místo webu a pamatuje si cíl', async () => {
    const res = await handle(get('/denik/?lek=paralen-sus'), testing());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Rozumím a chci pokračovat');
    expect(html).toContain('value="/denik/?lek=paralen-sus"');
    expect(html).not.toContain('SITE');
    expect(res.headers.get('X-Robots-Tag')).toContain('noindex');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('tlačítko uloží potvrzení a přesměruje na původní stránku', async () => {
    const res = await handle(consent('/denik/?lek=paralen-sus'), testing());
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/denik/?lek=paralen-sus');
    const cookie = res.headers.get('Set-Cookie')!;
    expect(cookie).toContain(CONSENT);
    expect(cookie).toContain('Secure');
  });

  it('po potvrzení pustí k obsahu, stále s noindex', async () => {
    const res = await handle(get('/', CONSENT), testing());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('SITE');
    expect(res.headers.get('X-Robots-Tag')).toContain('noindex');
  });

  it('potvrzení starší verze upozornění neplatí', async () => {
    const res = await handle(get('/', `${CONSENT_COOKIE}=0`), testing());
    expect(await res.text()).toContain('zkušebním provozu');
  });

  it('nepřesměruje mimo web a cíl v upozornění je bezpečně zapsaný', async () => {
    expect((await handle(consent('https://example.com/'), testing())).headers.get('Location')).toBe('/');
    expect((await handle(consent('//example.com/'), testing())).headers.get('Location')).toBe('/');
    expect(safeNext('/\\example.com')).toBe('/');
    expect(safeNext('/souhlas')).toBe('/');
    const html = await (await handle(get('/?x="><script>alert(1)</script>'), testing())).text();
    expect(html).not.toContain('<script>alert');
  });

  it('zakáže roboty i ve zkušebním provozu', async () => {
    expect(await (await handle(get('/robots.txt'), testing())).text()).toContain('Disallow: /');
  });
});
