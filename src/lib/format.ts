import { formatNumber } from './domain/dose.ts';
import type { Product, ProductDose, ProductForm, SubstanceId } from './domain/types.ts';

/** Název látky ve 2. pádě („dávka paracetamolu“). */
export const SUBSTANCE_GENITIVE: Record<SubstanceId, string> = {
  paracetamol: 'paracetamolu',
  ibuprofen: 'ibuprofenu',
};

export const FORM_LABEL: Record<ProductForm, string> = {
  suspension: 'sirup',
  suppository: 'čípek',
  tablet: 'tableta',
};

export const FORM_PLURAL: Record<ProductForm, string> = {
  suspension: 'Sirup',
  suppository: 'Čípky',
  tablet: 'Tablety',
};

export function unitLabel(product: Product, amount: number): string {
  if (product.strength.kind === 'perMl') return 'ml';
  if (product.form === 'suppository') return amount === 1 ? 'čípek' : 'čípky';
  if (amount === 0.5) return 'tablety';
  if (amount === 1) return 'tableta';
  return amount < 5 ? 'tablety' : 'tablet';
}

export function strengthLabel(product: Product): string {
  const s = product.strength;
  return s.kind === 'perMl' ? `${formatNumber(s.mgPerMl)} mg/ml` : `${formatNumber(s.mgPerUnit)} mg`;
}

export function amountLabel(product: Product, amount: number): string {
  const text = amount === 0.5 && product.strength.kind === 'perUnit' ? '½' : formatNumber(amount, 2);
  return `${text} ${unitLabel(product, amount)}`;
}

export function doseLabel(product: Product, dose: ProductDose): string {
  switch (dose.kind) {
    case 'liquid':
      return dose.minMl === dose.maxMl
        ? `${formatNumber(dose.maxMl)} ml`
        : `${formatNumber(dose.minMl)}–${formatNumber(dose.maxMl)} ml`;
    case 'units':
      return amountLabel(product, dose.units);
    case 'unsuitable':
      return dose.reason === 'too-strong'
        ? 'příliš silné pro tuto hmotnost'
        : dose.reason === 'too-weak'
          ? 'příliš slabé pro tuto hmotnost'
          : 'nelze přesně odměřit';
  }
}

/** „120–180 mg“, nebo jen „500 mg“, když se rozsah stropem zúží na jednu hodnotu. */
export function mgRangeLabel(minMg: number, maxMg: number): string {
  const min = formatNumber(minMg, 0);
  const max = formatNumber(maxMg, 0);
  return min === max ? `${max} mg` : `${min}–${max} mg`;
}

/** Kolik přípravku lze nejvýše podat za 24 hodin (zaokrouhleno dolů na krok odměrky). */
export function dailyAmount(product: Product, maxDailyMg: number): number {
  const s = product.strength;
  const step = s.kind === 'perMl' ? 0.5 : s.divisible ? 0.5 : 1;
  const per = s.kind === 'perMl' ? s.mgPerMl : s.mgPerUnit;
  return Math.floor(maxDailyMg / per / step + 1e-9) * step;
}

export function mgOf(product: Product, amount: number): number {
  const s = product.strength;
  return Math.round(amount * (s.kind === 'perMl' ? s.mgPerMl : s.mgPerUnit) * 100) / 100;
}

const timeFmt = new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'numeric' });

export const formatTime = (at: number): string => timeFmt.format(at);
export const formatDay = (at: number): string => dayFmt.format(at);

export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Hodnota pro <input type="datetime-local"> v místním čase. */
export function toLocalInput(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseDecimal(text: string): number {
  return Number(String(text).replace(',', '.').trim());
}

/** Věk v 1. pádě: „5 měsíců“, „2 roky“. */
export function ageLabel(months: number): string {
  if (months < 24) {
    if (months === 1) return '1 měsíc';
    return months >= 2 && months <= 4 ? `${months} měsíce` : `${months} měsíců`;
  }
  const years = Math.floor(months / 12);
  return years <= 4 ? `${years} roky` : `${years} let`;
}

const shortDayFmt = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric' });
const shortDayYearFmt = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });

/** „3. 12.“, u jiného roku než letošního „3. 12. 2025“. */
export function formatShortDay(at: number, now = Date.now()): string {
  return new Date(at).getFullYear() === new Date(now).getFullYear()
    ? shortDayFmt.format(at)
    : shortDayYearFmt.format(at);
}

/** Rozsah dnů deníku: „3. 12.“ nebo „3. 12. – 7. 12.“. */
export function formatDayRange(from: number, to: number, now = Date.now()): string {
  const a = formatShortDay(from, now);
  const b = formatShortDay(to, now);
  return a === b ? a : `${a} – ${b}`;
}

/** „1 záznam“, „3 záznamy“, „12 záznamů“. */
export function entriesLabel(count: number): string {
  if (count === 0) return 'bez záznamů';
  if (count === 1) return '1 záznam';
  return count <= 4 ? `${count} záznamy` : `${count} záznamů`;
}
