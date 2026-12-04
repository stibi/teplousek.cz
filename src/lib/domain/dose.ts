import type { DoseRange, Product, ProductDose, Substance, WeightCap } from './types.ts';

const EPS = 1e-9;

/** Zaokrouhlí dolů/nahoru na násobek kroku bez chyb plovoucí čárky. */
function floorTo(value: number, step: number): number {
  return Math.floor(value / step + EPS) * step;
}
function ceilTo(value: number, step: number): number {
  return Math.ceil(value / step - EPS) * step;
}
function tidy(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Stropy v mg platné pro danou hmotnost. */
export function capFor(substance: Substance, weightKg: number): WeightCap {
  let current = substance.caps[0]!;
  for (const cap of substance.caps) {
    if (cap.exclusive ? weightKg > cap.fromKg : weightKg >= cap.fromKg) current = cap;
  }
  return current;
}

/** Rozsah jednotlivé dávky a denní maximum v mg pro danou hmotnost. */
export function doseRange(substance: Substance, weightKg: number): DoseRange {
  const cap = capFor(substance, weightKg);
  const rawMin = substance.doseMgPerKg.min * weightKg;
  const rawMax = substance.doseMgPerKg.max * weightKg;
  const capped = rawMax > cap.maxSingleMg;
  const maxMg = Math.min(rawMax, cap.maxSingleMg);
  const minMg = Math.min(rawMin, maxMg);
  return {
    minMg: tidy(minMg),
    maxMg: tidy(maxMg),
    maxDailyMg: tidy(Math.min(substance.maxDailyMgPerKg * weightKg, cap.maxDailyMg)),
    maxSingleMg: cap.maxSingleMg,
    capped,
  };
}

/**
 * Přepočet dávky na konkrétní přípravek.
 * Tekutiny: rozsah v ml zaokrouhlený dovnitř povoleného rozsahu (na 0,5 ml, u malých
 * objemů na 0,1 ml). Kusové formy: největší počet kusů, který se vejde do rozsahu.
 */
export function productDose(product: Product, substance: Substance, weightKg: number): ProductDose {
  const range = doseRange(substance, weightKg);
  const s = product.strength;

  if (s.kind === 'perMl') {
    const rawMin = range.minMg / s.mgPerMl;
    const rawMax = range.maxMg / s.mgPerMl;
    let step = 0.5;
    if (ceilTo(rawMin, step) > floorTo(rawMax, step) + EPS) step = 0.1;
    const maxMl = tidy(floorTo(rawMax, step));
    // Když je rozsah užší než krok odměrky (dávka omezená stropem), zaokrouhlíme dolů:
    // nepatrně nižší dávka je bezpečnější než překročení maxima.
    const minMl = Math.min(tidy(ceilTo(rawMin, step)), maxMl);
    if (maxMl <= 0) return { kind: 'unsuitable', reason: 'no-fit' };
    return {
      kind: 'liquid',
      minMl,
      maxMl,
      minMg: tidy(minMl * s.mgPerMl),
      maxMg: tidy(maxMl * s.mgPerMl),
    };
  }

  const step = s.divisible ? 0.5 : 1;
  const candidates: number[] = [];
  for (let u = step; u <= s.maxUnits + EPS; u += step) candidates.push(u);
  const fits = candidates.filter((u) => {
    const mg = u * s.mgPerUnit;
    return mg >= range.minMg - EPS && mg <= range.maxMg + EPS;
  });
  if (fits.length > 0) {
    const units = fits[fits.length - 1]!;
    const mg = units * s.mgPerUnit;
    return { kind: 'units', units, mg: tidy(mg), mgPerKg: tidy(mg / weightKg) };
  }
  const smallest = candidates[0]! * s.mgPerUnit;
  const largest = candidates[candidates.length - 1]! * s.mgPerUnit;
  if (smallest > range.maxMg) return { kind: 'unsuitable', reason: 'too-strong' };
  if (largest < range.minMg) return { kind: 'unsuitable', reason: 'too-weak' };
  return { kind: 'unsuitable', reason: 'no-fit' };
}

export interface Eligibility {
  ok: boolean;
  /** Důvody, proč přípravek/látku nepodávat bez porady s lékařem. */
  problems: string[];
}

/** Kontrola věkových a hmotnostních omezení látky i konkrétního přípravku. */
export function eligibility(
  substance: Substance,
  product: Product | undefined,
  weightKg: number,
  ageMonths: number | undefined,
): Eligibility {
  const problems: string[] = [];
  const minWeight = Math.max(substance.minWeightKg, product?.minWeightKg ?? 0);
  const minAge = Math.max(substance.minAgeMonths, product?.minAgeMonths ?? 0);
  if (weightKg < minWeight) {
    problems.push(`Určeno pro děti od ${formatNumber(minWeight)} kg.`);
  }
  if (product?.maxWeightKg !== undefined && weightKg > product.maxWeightKg) {
    problems.push(`Určeno pro děti do ${formatNumber(product.maxWeightKg)} kg.`);
  }
  if (ageMonths !== undefined && ageMonths < minAge) {
    problems.push(`Určeno pro děti od ${formatAge(minAge)}.`);
  }
  return { ok: problems.length === 0, problems };
}

export function formatNumber(value: number, maxDecimals = 1): string {
  return new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: maxDecimals }).format(value);
}

export function formatAge(months: number): string {
  if (months < 24) {
    if (months === 1) return '1 měsíce';
    return `${months} měsíců`;
  }
  const years = Math.floor(months / 12);
  return years === 1 ? '1 roku' : `${years} let`;
}
