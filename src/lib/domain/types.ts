export type SubstanceId = 'paracetamol' | 'ibuprofen';

export interface Source {
  label: string;
  url: string;
}

export interface Substance {
  id: SubstanceId;
  name: string;
  /** Jednotlivá dávka v mg na kg hmotnosti. */
  doseMgPerKg: { min: number; max: number };
  /** Minimální odstup mezi dvěma dávkami téže látky (hodiny). */
  minIntervalHours: number;
  /** Maximální počet dávek za 24 hodin. */
  maxDosesPerDay: number;
  /** Maximální denní dávka v mg na kg hmotnosti. */
  maxDailyMgPerKg: number;
  /**
   * Stropy v mg podle hmotnosti, seřazené vzestupně podle `fromKg`. Platí poslední pásmo,
   * do kterého hmotnost spadá (od `fromKg` včetně, s `exclusive` až nad `fromKg`).
   */
  caps: WeightCap[];
  /** Od kolika měsíců věku lze podat bez porady s lékařem. */
  minAgeMonths: number;
  /** Od jaké hmotnosti lze podat bez porady s lékařem. */
  minWeightKg: number;
  warnings: string[];
  sources: Source[];
}

export interface WeightCap {
  fromKg: number;
  exclusive?: boolean;
  /** Strop jednotlivé dávky (mg). */
  maxSingleMg: number;
  /** Strop denní dávky (mg). */
  maxDailyMg: number;
}

export type ProductForm = 'suspension' | 'suppository' | 'tablet';

export type Strength =
  | { kind: 'perMl'; mgPerMl: number }
  | { kind: 'perUnit'; mgPerUnit: number; divisible: boolean; maxUnits: number };

export interface Product {
  id: string;
  name: string;
  substance: SubstanceId;
  form: ProductForm;
  strength: Strength;
  /** Omezení podle SPC konkrétního přípravku (přísnější než u látky). */
  minAgeMonths?: number;
  minWeightKg?: number;
  maxWeightKg?: number;
  note?: string;
  /** Cesta k fotografii balení (např. /leky/paralen-sus.webp). Bez ní se kreslí ilustrace. */
  image?: string;
  sources: Source[];
}

export interface Rules {
  /** Minimální odstup mezi dávkami různých látek při střídání (hodiny). */
  minHoursBetweenDifferentSubstances: number;
  /** Teplota (°C), od které se obvykle podává antipyretikum. */
  feverThresholdC: number;
  /** Teplota (°C), od které jde vždy o závažný stav (hyperpyrexie). */
  highFeverC: number;
  sources: Source[];
}

export interface DoseRange {
  minMg: number;
  maxMg: number;
  /** Maximum za 24 h v mg pro danou hmotnost. */
  maxDailyMg: number;
  /** Strop jednotlivé dávky (mg) platný pro danou hmotnost. */
  maxSingleMg: number;
  /** Dávka je omezena stropem v mg, ne hmotností. */
  capped: boolean;
}

export type ProductDose =
  | { kind: 'liquid'; minMl: number; maxMl: number; minMg: number; maxMg: number }
  | { kind: 'units'; units: number; mg: number; mgPerKg: number }
  | { kind: 'unsuitable'; reason: 'too-strong' | 'too-weak' | 'no-fit' };

export interface DoseEvent {
  /** Čas podání, epoch ms. */
  at: number;
  substance: SubstanceId;
  mg: number;
}

export type BlockReason = 'same-interval' | 'other-interval' | 'daily-count' | 'daily-amount';

export interface NextDose {
  substance: SubstanceId;
  /** Nejbližší čas, kdy lze látku podat (epoch ms). Pokud je <= now, lze hned. */
  availableAt: number;
  availableNow: boolean;
  /** Co aktuálně brání podání (prázdné, pokud lze podat hned). */
  blockedBy: BlockReason[];
  /** Podáno za posledních 24 h (mg) a kolik ještě zbývá do denního maxima. */
  givenLast24hMg: number;
  remainingDailyMg: number;
  dosesLast24h: number;
}
