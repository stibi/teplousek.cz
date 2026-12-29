// Krátký přehled návštěvnosti za poslední den (nebo N dní) z Workers Analytics Engine,
// psaný pro telefon. První řádek je nadpis, zbytek text. Roboti a pokusy skenerů (404)
// se nepočítají; jsou to počty, ne lidé – návštěvníky web nerozlišuje.
//
//   node scripts/stats-report.ts [dní]      (pnpm stats:report)
//
// Potřebuje CLOUDFLARE_ACCOUNT_ID a CLOUDFLARE_STATS_TOKEN jako scripts/stats.sh.
import { PRODUCTS } from '../src/lib/domain/data.ts';

const days = Number(process.argv[2] ?? 1);
if (!Number.isInteger(days) || days < 1 || days > 90) {
  console.error('Počet dní: 1–90');
  process.exit(2);
}
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_STATS_TOKEN;
if (!account || !token) {
  console.error('Chybí CLOUDFLARE_ACCOUNT_ID nebo CLOUDFLARE_STATS_TOKEN');
  process.exit(2);
}

interface Row {
  event: string;
  path: string;
  device: string;
  source: string;
  action: string;
  d1: string;
  d2: string;
  n: number;
}

const sql = `
  SELECT blob1 AS event, blob2 AS path, blob4 AS device, blob5 AS source,
         blob6 AS action, blob7 AS d1, blob8 AS d2, SUM(_sample_interval) AS n
  FROM teplousek_stats
  WHERE timestamp > NOW() - INTERVAL '${days}' DAY AND blob4 != 'bot'
  GROUP BY event, path, device, source, action, d1, d2
  FORMAT JSON`;

const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
  body: sql,
});
if (!res.ok) {
  console.error(`Analytics Engine: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  process.exit(1);
}
const rows: Row[] = ((await res.json()) as { data: Row[] }).data.map((r) => ({ ...r, n: Number(r.n) }));

const sum = (list: Row[]) => list.reduce((a, r) => a + r.n, 0);
const tally = (list: Row[], key: (r: Row) => string) => {
  const map = new Map<string, number>();
  for (const r of list) map.set(key(r), (map.get(key(r)) ?? 0) + r.n);
  return [...map].sort((a, b) => b[1] - a[1]);
};
const list = (pairs: [string, number][]) => pairs.map(([k, v]) => `${k} ${v}`).join(', ');
const productName = (id: string) => PRODUCTS.find((p) => p.id === id)?.name ?? id;

const PAGES: Record<string, string> = {
  '/': 'kalkulačka',
  '/denik/': 'deník',
  '/davkovani/': 'rady',
  '/davkovani/prehled/': 'zdroje',
  '/novinky/': 'novinky',
  '/soukromi/': 'soukromí',
};
const DEVICES: Record<string, string> = { phone: 'telefon', tablet: 'tablet', desktop: 'počítač' };

// /soukromi/ jde otevřít bez potvrzení upozornění, takže ho z velké části načítají skenery;
// do zobrazení se nepočítá.
const pages = rows.filter((r) => r.event === 'page' && r.path !== '(404)' && r.path !== '/soukromi/');
const shown = sum(rows.filter((r) => r.event === 'consent_shown'));
const accepted = sum(rows.filter((r) => r.event === 'consent_accepted'));
const ui = rows.filter((r) => r.event === 'ui');
const act = (name: string) => ui.filter((r) => r.action === name);

const views = sum(pages);
const period = days === 1 ? 'za 24 h' : `za ${days} dní`;
const lines: string[] = [];
lines.push(
  views + accepted + ui.length === 0
    ? `Teploušek ${period}: nikdo`
    : `Teploušek ${period}: ${views} zobrazení, ${accepted} nových návštěvníků`,
);

if (views > 0) {
  lines.push(`Stránky: ${list(tally(pages, (r) => PAGES[r.path] ?? r.path))}`);
  lines.push(`Zařízení: ${list(tally(pages, (r) => DEVICES[r.device] ?? r.device))}`);
}
lines.push(`Upozornění: zobrazeno ${shown}, potvrzeno ${accepted}`);

const results = act('calc_result');
if (results.length + act('calc_product').length > 0) {
  const warnings = sum(results.filter((r) => r.d2 !== 'ok'));
  lines.push(
    `Kalkulačka: ${sum(results)} výsledků` +
      (results.length ? ` (${list(tally(results, (r) => productName(r.d1)))})` : '') +
      (warnings ? `, z toho ${warnings}× varování` : ''),
  );
}

const diary: [string, number][] = (
  [
    ['nové dítě', sum(act('diary_child_added'))],
    ['nová nemoc', sum(act('diary_illness_started'))],
    ['řádek', sum(act('diary_entry_added'))],
    ['úprava', sum(act('diary_entry_edited'))],
    ['tisk', sum(act('diary_printed'))],
    ['záloha', sum(act('diary_backup_saved'))],
    ['obnovení', sum(act('diary_backup_restored'))],
  ] as [string, number][]
).filter(([, v]) => v > 0);
if (diary.length) lines.push(`Deník: ${list(diary)}`);

const errors = act('js_error');
lines.push(
  errors.length
    ? `Chyby: ${list(tally(errors, (r) => `${r.d1} ${r.d2}`))}`
    : 'Chyby: žádné',
);

// Jen u zobrazených stránek: odkazy u upozornění bývají spam skenerů.
const sources = tally(
  pages.filter((r) => r.source !== '' && r.source !== '(direct)'),
  (r) => r.source,
).slice(0, 3);
if (sources.length) lines.push(`Odkud: ${list(sources)}`);

console.log(lines.join('\n'));
