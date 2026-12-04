import type { Product, Rules, Source, Substance, SubstanceId } from './types.ts';

/**
 * Jediný zdroj pravdy pro všechny lékařské hodnoty na webu.
 *
 * Hodnoty vycházejí z rešerše v docs/reserse.md (SPC ze SÚKL, stav k 15. 11. 2026).
 * Kde se zdroje liší, je zvolena jedna varianta a rozpor je popsán v
 * docs/revize-otazky.md. Dokud data neschválí lékař, zůstává DATA_REVIEWED = false
 * a web zobrazuje upozornění „pracovní verze“.
 */
export const DATA_REVIEWED = false;

const spc = (label: string, code: string): Source => ({
  label: `SPC ${label}`,
  url: `https://prehledy.sukl.cz/dlp/v1/dokumenty/${code}/spc`,
});

const SRC = {
  paralenSus: spc('Paralen SUS 24 mg/ml', '0254431'),
  paralenSup100: spc('Paralen 100 mg čípky', '0254421'),
  paralenSup500: spc('Paralen 500 mg čípky', '0254420'),
  paralenTbl125: spc('Paralen 125 mg tablety', '0254422'),
  paralenTbl500: spc('Paralen 500 mg tablety', '0254048'),
  panadolSus: spc('Panadol pro děti jahoda 24 mg/ml', '0267046'),
  panadolSup125: spc('Panadol Baby 125 mg čípky', '0208840'),
  panadolSup250: spc('Panadol Junior 250 mg čípky', '0208841'),
  nurofenSus20: spc('Nurofen pro děti 20 mg/ml', '0237383'),
  nurofenSus40: spc('Nurofen pro děti 40 mg/ml', '0238188'),
  nurofenSup60: spc('Nurofen pro děti 60 mg čípky', '0241119'),
  nurofenSup125: spc('Nurofen pro děti 125 mg čípky', '0238169'),
  ibalginBaby: spc('Ibalgin Baby 20 mg/ml', '0254306'),
  brufenSir: spc('Brufen 20 mg/ml sirup', '0268914'),
  drmaxSus: spc('Ibuprofen Dr.Max 20 mg/ml', '0218504'),
  inflanor20: spc('Inflanor 20 mg/ml', '0274535'),
  inflanor40: spc('Inflanor 40 mg/ml', '0274536'),
  ibalgin200: spc('Ibalgin 200', '0254293'),
  ibalgin400: spc('Ibalgin 400', '0254299'),
  nurofen200: spc('Nurofen 200 mg', '0237342'),
  brufen400: spc('Brufen 400 mg', '0266735'),
  motol: {
    label: 'FN Motol: Horečka u dětí (2025)',
    url: 'https://www.fnmotol.cz/wp-content/uploads/2025/11/horecka.pdf',
  },
  suklInfolist: {
    label: 'SÚKL Infolisty 01/2012: Horečka u dětí',
    url: 'https://sukl.gov.cz/wp-content/uploads/2023/12/Infolisty_leden_horecky_u_deti.pdf',
  },
  nakopci: {
    label: 'Ordinace Na Kopci: Jak správně dávkovat antipyretika (2022)',
    url: 'https://ordinacenakopci.cz/wp-content/uploads/2022/04/davkovani-leku-proti-teplote.pdf',
  },
  vitalia: {
    label: 'Vitalia.cz: Pozor na dávkování léků na horečku (2025)',
    url: 'https://www.vitalia.cz/clanky/davkovani-leku-proti-horecce/',
  },
  nice: {
    label: 'NICE NG143: Fever in under 5s',
    url: 'https://www.nice.org.uk/guidance/ng143/chapter/recommendations',
  },
} satisfies Record<string, Source>;

export const SUBSTANCES: Substance[] = [
  {
    id: 'paracetamol',
    name: 'Paracetamol',
    doseMgPerKg: { min: 10, max: 15 },
    // SPC: obvykle 6 h; zkrácení na 4 h jen při dodržení denní dávky – zatím nenabízíme.
    minIntervalHours: 6,
    maxDosesPerDay: 4,
    maxDailyMgPerKg: 60,
    caps: [
      { fromKg: 0, maxSingleMg: 500, maxDailyMg: 1500 },
      { fromKg: 26, maxSingleMg: 500, maxDailyMg: 2000 },
      { fromKg: 40, maxSingleMg: 500, maxDailyMg: 3000 },
      { fromKg: 50, exclusive: true, maxSingleMg: 1000, maxDailyMg: 4000 },
    ],
    minAgeMonths: 3,
    minWeightKg: 5,
    warnings: [
      'Nepodávejte při těžkém onemocnění jater nebo akutním zánětu jater.',
      'Nekombinujte s jinými léky, které obsahují paracetamol (např. léky na chřipku a nachlazení).',
      'Nepřekračujte doporučenou dávku – vyšší dávky mohou vážně poškodit játra.',
      'Čípky nepodávejte při nedávném krvácení z konečníku nebo zánětu konečníku.',
      'U dětí s onemocněním jater, ledvin nebo s deficitem G6PD se poraďte s lékařem.',
    ],
    sources: [SRC.paralenSus, SRC.panadolSus, SRC.paralenSup100, SRC.paralenTbl500],
  },
  {
    id: 'ibuprofen',
    name: 'Ibuprofen',
    doseMgPerKg: { min: 5, max: 10 },
    minIntervalHours: 6,
    maxDosesPerDay: 3,
    maxDailyMgPerKg: 30,
    // Stropy se mezi SPC liší (do 30 kg 400–600 mg/den) – viz docs/revize-otazky.md, bod 3.
    caps: [
      { fromKg: 0, maxSingleMg: 400, maxDailyMg: 600 },
      { fromKg: 30, maxSingleMg: 400, maxDailyMg: 800 },
      { fromKg: 40, maxSingleMg: 400, maxDailyMg: 1200 },
    ],
    minAgeMonths: 3,
    minWeightKg: 5,
    warnings: [
      'Nepodávejte dítěti, které je dehydratované – zvrací, má průjem nebo odmítá pít. Hrozí poškození ledvin.',
      'Nepodávejte při planých neštovicích.',
      'Nepodávejte při alergii na ibuprofen, kyselinu acetylsalicylovou nebo jiné protizánětlivé léky.',
      'Nepodávejte při žaludečním vředu nebo krvácení do trávicího traktu a při závažném onemocnění srdce, jater nebo ledvin.',
      'U dětí s astmatem, alergiemi nebo poruchou srážlivosti krve se poraďte s lékařem.',
      'Kojenci 3–5 měsíců: pokud se stav zhorší nebo potíže trvají déle než 24 hodin, vyhledejte lékaře.',
    ],
    sources: [SRC.nurofenSus20, SRC.ibalginBaby, SRC.brufenSir, SRC.nurofenSup60],
  },
];

const YEARS = 12;

export const PRODUCTS: Product[] = [
  // --- Paracetamol ---------------------------------------------------------
  {
    id: 'paralen-sus',
    name: 'Paralen sirup',
    substance: 'paracetamol',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 24 },
    sources: [SRC.paralenSus],
  },
  {
    id: 'panadol-sus',
    name: 'Panadol pro děti',
    substance: 'paracetamol',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 24 },
    sources: [SRC.panadolSus],
  },
  {
    id: 'paralen-sup-100',
    name: 'Paralen čípky 100',
    substance: 'paracetamol',
    form: 'suppository',
    strength: { kind: 'perUnit', mgPerUnit: 100, divisible: false, maxUnits: 2 },
    minWeightKg: 7,
    maxWeightKg: 20,
    sources: [SRC.paralenSup100],
  },
  {
    id: 'panadol-sup-125',
    name: 'Panadol Baby čípky',
    substance: 'paracetamol',
    form: 'suppository',
    strength: { kind: 'perUnit', mgPerUnit: 125, divisible: false, maxUnits: 2 },
    minWeightKg: 9,
    maxWeightKg: 20,
    sources: [SRC.panadolSup125],
  },
  {
    id: 'panadol-sup-250',
    name: 'Panadol Junior čípky',
    substance: 'paracetamol',
    form: 'suppository',
    strength: { kind: 'perUnit', mgPerUnit: 250, divisible: false, maxUnits: 1 },
    minWeightKg: 15,
    sources: [SRC.panadolSup250],
  },
  {
    id: 'paralen-sup-500',
    name: 'Paralen čípky 500',
    substance: 'paracetamol',
    form: 'suppository',
    strength: { kind: 'perUnit', mgPerUnit: 500, divisible: false, maxUnits: 1 },
    minAgeMonths: 9 * YEARS,
    minWeightKg: 33,
    sources: [SRC.paralenSup500],
  },
  {
    id: 'paralen-tbl-125',
    name: 'Paralen tablety 125',
    substance: 'paracetamol',
    form: 'tablet',
    strength: { kind: 'perUnit', mgPerUnit: 125, divisible: true, maxUnits: 3 },
    minAgeMonths: 3 * YEARS,
    sources: [SRC.paralenTbl125],
  },
  {
    id: 'paralen-tbl-500',
    name: 'Paralen tablety 500',
    substance: 'paracetamol',
    form: 'tablet',
    strength: { kind: 'perUnit', mgPerUnit: 500, divisible: true, maxUnits: 2 },
    minAgeMonths: 6 * YEARS,
    minWeightKg: 20,
    sources: [SRC.paralenTbl500],
  },

  // --- Ibuprofen -----------------------------------------------------------
  {
    id: 'nurofen-sus-20',
    name: 'Nurofen pro děti',
    substance: 'ibuprofen',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 20 },
    sources: [SRC.nurofenSus20],
  },
  {
    id: 'ibalgin-baby',
    name: 'Ibalgin Baby',
    substance: 'ibuprofen',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 20 },
    minWeightKg: 6,
    sources: [SRC.ibalginBaby],
  },
  {
    id: 'brufen-sir',
    name: 'Brufen sirup',
    substance: 'ibuprofen',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 20 },
    sources: [SRC.brufenSir],
  },
  {
    id: 'drmax-sus-20',
    name: 'Ibuprofen Dr.Max',
    substance: 'ibuprofen',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 20 },
    sources: [SRC.drmaxSus],
  },
  {
    id: 'inflanor-20',
    name: 'Inflanor',
    substance: 'ibuprofen',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 20 },
    sources: [SRC.inflanor20],
  },
  {
    id: 'nurofen-sus-40',
    name: 'Nurofen pro děti silný',
    substance: 'ibuprofen',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 40 },
    minAgeMonths: 6 * YEARS,
    minWeightKg: 20,
    sources: [SRC.nurofenSus40],
  },
  {
    id: 'inflanor-40',
    name: 'Inflanor silný',
    substance: 'ibuprofen',
    form: 'suspension',
    strength: { kind: 'perMl', mgPerMl: 40 },
    sources: [SRC.inflanor40],
  },
  {
    id: 'nurofen-sup-60',
    name: 'Nurofen čípky 60',
    substance: 'ibuprofen',
    form: 'suppository',
    strength: { kind: 'perUnit', mgPerUnit: 60, divisible: false, maxUnits: 1 },
    minWeightKg: 6,
    maxWeightKg: 12.5,
    sources: [SRC.nurofenSup60],
  },
  {
    id: 'nurofen-sup-125',
    name: 'Nurofen čípky 125',
    substance: 'ibuprofen',
    form: 'suppository',
    strength: { kind: 'perUnit', mgPerUnit: 125, divisible: false, maxUnits: 1 },
    minWeightKg: 12.5,
    maxWeightKg: 20.5,
    sources: [SRC.nurofenSup125],
  },
  {
    id: 'ibalgin-200',
    name: 'Ibalgin 200',
    substance: 'ibuprofen',
    form: 'tablet',
    strength: { kind: 'perUnit', mgPerUnit: 200, divisible: false, maxUnits: 2 },
    minAgeMonths: 6 * YEARS,
    sources: [SRC.ibalgin200],
  },
  {
    id: 'nurofen-200',
    name: 'Nurofen 200',
    substance: 'ibuprofen',
    form: 'tablet',
    strength: { kind: 'perUnit', mgPerUnit: 200, divisible: false, maxUnits: 2 },
    minAgeMonths: 6 * YEARS,
    minWeightKg: 20,
    sources: [SRC.nurofen200],
  },
  {
    id: 'ibalgin-400',
    name: 'Ibalgin 400',
    substance: 'ibuprofen',
    form: 'tablet',
    strength: { kind: 'perUnit', mgPerUnit: 400, divisible: false, maxUnits: 1 },
    minAgeMonths: 12 * YEARS,
    sources: [SRC.ibalgin400],
  },
  {
    id: 'brufen-400',
    name: 'Brufen 400',
    substance: 'ibuprofen',
    form: 'tablet',
    strength: { kind: 'perUnit', mgPerUnit: 400, divisible: false, maxUnits: 1 },
    minAgeMonths: 12 * YEARS,
    minWeightKg: 40,
    sources: [SRC.brufen400],
  },
];

export const RULES: Rules = {
  // České zdroje uvádějí 3–4 h (FN Motol, Ordinace Na Kopci) nebo 4 h (Vitalia) – bereme přísnější.
  minHoursBetweenDifferentSubstances: 4,
  // 38,0 °C v podpaží; v konečníku 38,5 °C.
  feverThresholdC: 38,
  // Hyperpyrexie – vždy závažný stav.
  highFeverC: 41,
  sources: [SRC.motol, SRC.suklInfolist, SRC.nakopci, SRC.vitalia, SRC.nice],
};

export function substanceById(id: SubstanceId): Substance {
  const found = SUBSTANCES.find((s) => s.id === id);
  if (!found) throw new Error(`Neznámá látka: ${id}`);
  return found;
}

export function productById(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}
