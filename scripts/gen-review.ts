// Vygeneruje docs/revize-davkovani.md – podklad pro lékařskou revizi hodnot,
// se kterými kalkulačka a deník počítají. Spouští se: pnpm docs:revize
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS, RULES, SUBSTANCES } from '../src/lib/domain/data.ts';
import { doseRange, formatAge, formatNumber, productDose } from '../src/lib/domain/dose.ts';
import { FORM_LABEL, doseLabel, mgRangeLabel, strengthLabel } from '../src/lib/format.ts';
import type { Source } from '../src/lib/domain/types.ts';

const WEIGHTS = [4, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50];
const n = (v: number) => formatNumber(v, 1);
const links = (sources: Source[]) =>
  sources.length ? sources.map((s) => `[${s.label}](${s.url})`).join(', ') : '**chybí zdroj**';

const out: string[] = [];
out.push(
  '# Podklad pro lékařskou revizi dávkování',
  '',
  '> Soubor je generovaný ze `src/lib/domain/data.ts` příkazem `pnpm docs:revize` – needitujte ho ručně.',
  '> Připomínky zapisujte do `docs/revize-pripominky.md` nebo jako issue na GitHubu.',
  '',
  'Tyto hodnoty používá kalkulačka i deník. Prosíme o kontrolu každého řádku: je hodnota správná,',
  'bezpečná a odpovídá současné praxi? Rešerše, ze které hodnoty vycházejí, je v `docs/reserse.md`.',
  '',
  '## 1. Účinné látky',
  '',
);

for (const s of SUBSTANCES) {
  out.push(
    `### ${s.name}`,
    '',
    '| Parametr | Hodnota | OK? |',
    '|---|---|---|',
    `| Jednotlivá dávka | ${n(s.doseMgPerKg.min)}–${n(s.doseMgPerKg.max)} mg/kg | ☐ |`,
    `| Minimální odstup mezi dávkami | ${s.minIntervalHours} h | ☐ |`,
    `| Maximální počet dávek za 24 h | ${s.maxDosesPerDay} | ☐ |`,
    `| Maximální denní dávka | ${n(s.maxDailyMgPerKg)} mg/kg | ☐ |`,
    ...s.caps.map(
      (c) =>
        `| Stropy ${c.exclusive ? 'nad' : 'od'} ${n(c.fromKg)} kg | ${n(c.maxSingleMg)} mg na dávku, ${n(c.maxDailyMg)} mg za 24 h | ☐ |`,
    ),
    `| Bez porady s lékařem od věku | ${formatAge(s.minAgeMonths)} | ☐ |`,
    `| Bez porady s lékařem od hmotnosti | ${n(s.minWeightKg)} kg | ☐ |`,
    '',
    'Zobrazovaná varování:',
    '',
    ...(s.warnings.length ? s.warnings.map((w) => `- ☐ ${w}`) : ['- (žádná)']),
    '',
    `Zdroje: ${links(s.sources)}`,
    '',
  );
}

out.push(
  '## 2. Pravidla deníku',
  '',
  '| Pravidlo | Hodnota | OK? |',
  '|---|---|---|',
  `| Minimální odstup mezi dávkami různých látek (střídání) | ${n(RULES.minHoursBetweenDifferentSubstances)} h | ☐ |`,
  `| Teplota, od které se doporučuje podat lék | ${n(RULES.feverThresholdC)} °C | ☐ |`,
  `| Teplota, při které deník doporučí kontaktovat lékaře | ${n(RULES.highFeverC)} °C | ☐ |`,
  '',
  'Jak deník počítá čas další dávky – lék nabídne, až když platí vše najednou:',
  '',
  '1. od poslední dávky téže látky uplynul minimální odstup,',
  '2. od poslední dávky jiné látky uplynul odstup pro střídání,',
  '3. za posledních 24 hodin (klouzavě, ne od půlnoci) nebyl vyčerpán maximální počet dávek,',
  '4. do maximální denní dávky zbývá aspoň nejnižší účinná jednotlivá dávka.',
  '',
  `Zdroje: ${links(RULES.sources)}`,
  '',
  '## 3. Přípravky',
  '',
  '| Přípravek | Látka | Forma | Síla | Omezení přípravku | Zdroj | OK? |',
  '|---|---|---|---|---|---|---|',
);

for (const p of PRODUCTS) {
  const limits = [
    p.minAgeMonths !== undefined ? `od ${formatAge(p.minAgeMonths)}` : '',
    p.minWeightKg !== undefined ? `od ${n(p.minWeightKg)} kg` : '',
    p.maxWeightKg !== undefined ? `do ${n(p.maxWeightKg)} kg` : '',
    p.strength.kind === 'perUnit'
      ? `${p.strength.divisible ? 'lze půlit' : 'nedělit'}, max. ${p.strength.maxUnits} ks na dávku`
      : '',
    p.note ?? '',
  ]
    .filter(Boolean)
    .join('; ');
  const substance = SUBSTANCES.find((s) => s.id === p.substance)!;
  out.push(
    `| ${p.name} | ${substance.name} | ${FORM_LABEL[p.form]} | ${strengthLabel(p)} | ${limits || '–'} | ${links(p.sources)} | ☐ |`,
  );
}

out.push(
  '',
  '## 4. Vypočtené dávky pro vzorové hmotnosti',
  '',
  'Přesně to, co kalkulačka zobrazí. U tekutin je rozsah zaokrouhlen dovnitř povoleného rozmezí',
  '(na 0,5 ml, u velmi malých objemů na 0,1 ml). „–“ znamená, že se přípravek pro danou hmotnost',
  'nenabídne (příliš silný, příliš slabý, nebo mimo hmotnostní limit přípravku).',
  '',
  'Tabulka je podle hmotnosti, věková omezení přípravků (viz oddíl 3) se v ní neprojevují.',
  'Kalkulačka je uplatní, pokud rodič zadá věk.',
  '',
);

for (const s of SUBSTANCES) {
  const products = PRODUCTS.filter((p) => p.substance === s.id);
  out.push(
    `### ${s.name}`,
    '',
    `| Hmotnost | Dávka | Max. za 24 h (mg) | ${products.map((p) => `${p.name} (${FORM_LABEL[p.form]} ${strengthLabel(p)})`).join(' | ')} |`,
    `|---|---|---|${products.map(() => '---').join('|')}|`,
  );
  for (const w of WEIGHTS) {
    const r = doseRange(s, w);
    const cells = products.map((p) => {
      if (w < Math.max(s.minWeightKg, p.minWeightKg ?? 0)) return '–';
      if (p.maxWeightKg !== undefined && w > p.maxWeightKg) return '–';
      const d = productDose(p, s, w);
      return d.kind === 'unsuitable' ? '–' : doseLabel(p, d);
    });
    out.push(
      `| ${n(w)} kg | ${mgRangeLabel(r.minMg, r.maxMg)} | ${formatNumber(r.maxDailyMg, 0)} | ${cells.join(' | ')} |`,
    );
  }
  out.push('');
}

const target = join(import.meta.dirname, '..', 'docs', 'revize-davkovani.md');
writeFileSync(target, out.join('\n'));
console.log(`Zapsáno: ${target}`);
