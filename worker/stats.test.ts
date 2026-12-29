import { describe, expect, it } from 'vitest';
import { CONSENT_COOKIE, CONSENT_VERSION, handle, type Env } from './gate.ts';
import { deviceOf, isPagePath, sourceOf, type StatsDataset } from './stats.ts';

type Point = Parameters<StatsDataset['writeDataPoint']>[0];

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const CONSENT = `${CONSENT_COOKIE}=${CONSENT_VERSION}`;

function setup(mode: string, asset: () => Response = () => html('SITE')) {
  const points: Point[] = [];
  const env: Env = {
    ACCESS_MODE: mode,
    ASSETS: { fetch: async () => asset() },
    STATS: { writeDataPoint: (p) => points.push(p) },
  };
  return { env, points };
}
const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://teplousek.cz${path}`, { headers: { 'User-Agent': IPHONE, ...headers } });

describe('počítání návštěvnosti', () => {
  it('zobrazení stránky zapíše událost, cestu bez query, zařízení a zdroj', async () => {
    const { env, points } = setup('public');
    await handle(get('/denik/?lek=paralen-sus', { Referer: 'https://www.google.com/search?q=horecka' }), env);
    expect(points).toEqual([
      { indexes: ['page'], blobs: ['page', '/denik/', 'XX', 'phone', 'google.com'], doubles: [200] },
    ]);
  });

  it('neukládá IP adresu, User-Agent ani cookies', async () => {
    const { env, points } = setup('testing');
    await handle(get('/', { Cookie: CONSENT, 'CF-Connecting-IP': '203.0.113.7' }), env);
    const stored = JSON.stringify(points);
    expect(stored).not.toContain('203.0.113.7');
    expect(stored).not.toContain('iPhone');
    expect(stored).not.toContain(CONSENT_COOKIE);
  });

  it('nepočítá soubory, přesměrování ani předběžná načtení', async () => {
    const css = setup('public', () => new Response('', { headers: { 'Content-Type': 'text/css' } }));
    await handle(get('/_astro/a.css'), css.env);
    const redirect = setup('public', () => new Response(null, { status: 307, headers: { Location: '/denik/' } }));
    await handle(get('/denik'), redirect.env);
    const prefetch = setup('public');
    await handle(get('/', { 'Sec-Purpose': 'prefetch' }), prefetch.env);
    expect([...css.points, ...redirect.points, ...prefetch.points]).toEqual([]);
  });

  it('neexistující stránku zapíše jako (404), ne pod zadanou adresou', async () => {
    const { env, points } = setup('public', () => html('nenalezeno', 404));
    await handle(get('/neco/tajneho/'), env);
    expect(points[0]!.blobs!.slice(0, 2)).toEqual(['page', '(404)']);
  });

  it('ve zkušebním provozu počítá upozornění, potvrzení i stránky', async () => {
    const { env, points } = setup('testing');
    await handle(get('/denik/'), env);
    await handle(
      new Request('https://teplousek.cz/souhlas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': IPHONE },
        body: 'next=%2Fdenik%2F',
      }),
      env,
    );
    await handle(get('/denik/', { Cookie: CONSENT }), env);
    expect(points.map((p) => p.blobs![0])).toEqual(['consent_shown', 'consent_accepted', 'page']);
  });

  it('zásady soukromí a styly jdou otevřít i bez potvrzení', async () => {
    const { env } = setup('testing', () => html('SOUKROMI'));
    expect(await (await handle(get('/soukromi/'), env)).text()).toBe('SOUKROMI');
    expect(await (await handle(get('/_astro/a.css'), env)).text()).toBe('SOUKROMI');
    expect(await (await handle(get('/denik/'), env)).text()).toContain('zkušebním provozu');
  });

  it('v soukromém režimu bez klíče zapíše locked a zásady nepustí', async () => {
    const { env, points } = setup('private');
    const res = await handle(get('/soukromi/'), env);
    expect(res.status).toBe(401);
    expect(points[0]!.blobs![0]).toBe('locked');
  });

  it('chyba při zápisu statistiky web neshodí', async () => {
    const env: Env = {
      ACCESS_MODE: 'public',
      ASSETS: { fetch: async () => html('SITE') },
      STATS: {
        writeDataPoint: () => {
          throw new Error('limit');
        },
      },
    };
    expect(await (await handle(get('/'), env)).text()).toBe('SITE');
  });

  it('bez nastaveného datasetu funguje web jako dřív', async () => {
    const res = await handle(get('/'), { ACCESS_MODE: 'public', ASSETS: { fetch: async () => html('SITE') } });
    expect(res.status).toBe(200);
  });
});

describe('události ze stránky', () => {
  const post = (body: string, origin = 'https://teplousek.cz') =>
    new Request('https://teplousek.cz/api/e', {
      method: 'POST',
      headers: { Origin: origin, 'User-Agent': IPHONE, 'Content-Type': 'text/plain;charset=UTF-8' },
      body,
    });
  const valid = JSON.stringify({ e: 'diary_entry_added', p: '/denik/', d: { kind: 'temperature' } });

  it('uloží platnou událost ve všech režimech, bez potvrzení i klíče', async () => {
    for (const mode of ['public', 'testing', 'private']) {
      const { env, points } = setup(mode);
      const res = await handle(post(valid), env);
      expect(res.status).toBe(204);
      expect(points).toEqual([
        {
          indexes: ['diary_entry_added'],
          blobs: ['ui', '/denik/', 'XX', 'phone', '', 'diary_entry_added', 'temperature'],
          doubles: [1],
        },
      ]);
    }
  });

  it('odmítne cizí web, jinou metodu, velké tělo a neplatnou událost', async () => {
    const { env, points } = setup('public');
    expect((await handle(post(valid, 'https://example.com'), env)).status).toBe(403);
    expect((await handle(new Request('https://teplousek.cz/api/e'), env)).status).toBe(405);
    expect((await handle(post('x'.repeat(2000)), env)).status).toBe(413);
    expect((await handle(post('{nesmysl'), env)).status).toBe(400);
    expect((await handle(post(JSON.stringify({ e: 'diary_entry_added', p: '/denik/', d: { kind: '38,5' } })), env)).status).toBe(400);
    expect(points).toEqual([]);
  });

  it('nevydá obsah webu', async () => {
    const { env } = setup('public');
    const res = await handle(post(valid), env);
    expect(await res.text()).toBe('');
  });
});

describe('upozornění a skenery', () => {
  it('upozornění počítá jen u adres stránek, ne u pokusů skenerů', async () => {
    const { env, points } = setup('testing');
    for (const path of ['/wp-login.php', '/.env', '/.git/config', '/config.json', '/xmlrpc.php', '/denik']) {
      await handle(get(path), env);
    }
    expect(points).toEqual([]);
    await handle(get('/'), env);
    await handle(get('/denik/?lek=paralen-sus'), env);
    await handle(get('/davkovani/prehled/'), env);
    expect(points.map((p) => p.blobs!.slice(0, 2))).toEqual([
      ['consent_shown', '/'],
      ['consent_shown', '/denik/'],
      ['consent_shown', '/davkovani/prehled/'],
    ]);
  });

  it('skenerům upozornění dál ukazuje, jen ho nepočítá', async () => {
    const { env, points } = setup('testing');
    const res = await handle(get('/wp-login.php'), env);
    expect(await res.text()).toContain('zkušebním provozu');
    expect(points).toEqual([]);
  });

  it('zamčenou stránku počítá stejně jen u adres stránek', async () => {
    const { env, points } = setup('private');
    await handle(get('/.env'), env);
    await handle(get('/denik/'), env);
    expect(points.map((p) => p.blobs!.slice(0, 2))).toEqual([['locked', '/denik/']]);
  });

  it('isPagePath pozná stránky webu', () => {
    expect(isPagePath('/')).toBe(true);
    expect(isPagePath('/davkovani/prehled/')).toBe(true);
    expect(isPagePath('/wp-login.php')).toBe(false);
    expect(isPagePath('/.git/config')).toBe(false);
    expect(isPagePath('/denik')).toBe(false);
    expect(isPagePath('//')).toBe(false);
  });
});

describe('zařízení a zdroj', () => {
  it('rozliší telefon, tablet, počítač a roboty', () => {
    expect(deviceOf(IPHONE)).toBe('phone');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36')).toBe('phone');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-X710) Safari/537.36')).toBe('tablet');
    expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)')).toBe('tablet');
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0')).toBe('desktop');
    expect(deviceOf('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe('bot');
    expect(deviceOf('curl/8.5.0')).toBe('bot');
    expect(deviceOf(null)).toBe('bot');
  });

  it('ze zdroje nechá jen doménu; přechod uvnitř webu je prázdný', () => {
    expect(sourceOf('https://m.facebook.com/story.php?id=123')).toBe('m.facebook.com');
    expect(sourceOf('https://teplousek.cz/denik/')).toBe('');
    expect(sourceOf('https://www.teplousek.cz/')).toBe('');
    expect(sourceOf(null)).toBe('(direct)');
    expect(sourceOf('nesmysl')).toBe('(direct)');
  });
});
