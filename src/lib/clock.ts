import type { NextDose } from './domain/types.ts';

/**
 * Geometrie a stav hodin „kdy je možná další dávka“. Bez UI, aby šla testovat.
 * Úhly jsou ve stupních po směru hodinových ručiček od dvanáctky.
 */

const MINUTE = 60 * 1000;
/** Ciferník má 12 hodin. */
export const FACE_MS = 12 * 60 * MINUTE;

/** Úhel ručičky pro daný okamžik (místní čas) na dvanáctihodinovém ciferníku. */
export function clockAngle(at: number): number {
  const d = new Date(at);
  const minutes = (d.getHours() % 12) * 60 + d.getMinutes() + d.getSeconds() / 60;
  return (minutes / 720) * 360;
}

/** Bod na kružnici se středem (cx, cy) v daném úhlu. */
export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [round(cx + r * Math.sin(rad)), round(cy - r * Math.cos(rad))];
}

const round = (n: number) => Math.round(n * 100) / 100;

/** SVG cesta oblouku od úhlu `from` o `sweep` stupňů po směru ručiček (0 < sweep < 360). */
export function arcPath(cx: number, cy: number, r: number, from: number, sweep: number): string {
  const [x0, y0] = polar(cx, cy, r, from);
  const [x1, y1] = polar(cx, cy, r, from + sweep);
  const large = sweep > 180 ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

export type Ring =
  /** Lze podat hned – kruh je prázdný. */
  | { kind: 'ready' }
  /** Čeká se méně než 12 h – oblouk od teď do chvíle, kdy lze podat. */
  | { kind: 'arc'; from: number; sweep: number }
  /** Čeká se 12 h a víc – oblouk by se překryl, kreslí se celý kruh jinak. */
  | { kind: 'full' };

/** Co ukázat na kruhu jedné látky. */
export function ringFor(now: number, availableAt: number): Ring {
  const wait = availableAt - now;
  if (wait <= 0) return { kind: 'ready' };
  if (wait >= FACE_MS) return { kind: 'full' };
  // Aspoň malý kousek, aby byl oblouk vidět i minutu před koncem.
  const sweep = Math.max(2, (wait / FACE_MS) * 360);
  return { kind: 'arc', from: clockAngle(now), sweep };
}

export type Headline =
  /** Za 24 h nic podáno – střed ukazuje čas. */
  | { kind: 'idle' }
  /** Některou látku lze podat hned. */
  | { kind: 'ready'; substances: NextDose['substance'][] }
  /** Všechno čeká – ukazujeme nejbližší. */
  | { kind: 'wait'; next: NextDose }
  /** Žádnou látku nelze podat bez porady s lékařem (nízká váha). */
  | { kind: 'none' };

/**
 * Co napsat doprostřed hodin. `advice` jsou jen látky, které lze dítěti dát
 * (bez těch, kde je potřeba porada s lékařem).
 */
export function headline(advice: NextDose[]): Headline {
  if (advice.length === 0) return { kind: 'none' };
  if (advice.every((a) => a.availableNow && a.dosesLast24h === 0)) return { kind: 'idle' };
  const ready = advice.filter((a) => a.availableNow);
  if (ready.length > 0) return { kind: 'ready', substances: ready.map((a) => a.substance) };
  const next = advice.reduce((best, a) => (a.availableAt < best.availableAt ? a : best));
  return { kind: 'wait', next };
}

/** „zítra “, když je okamžik až v jiném kalendářním dni než teď (místní čas), jinak prázdné. */
export function dayPrefix(at: number, now: number): string {
  const a = new Date(at);
  const n = new Date(now);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(a) - startOf(n)) / (24 * 60 * MINUTE));
  if (days <= 0) return '';
  if (days === 1) return 'zítra ';
  return 'pozítří ';
}
