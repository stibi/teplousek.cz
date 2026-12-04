import { doseRange } from './dose.ts';
import type { BlockReason, DoseEvent, NextDose, Rules, Substance } from './types.ts';

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

/**
 * Kdy lze nejdříve podat další dávku dané látky.
 *
 * Hlídá čtyři podmínky a vrací nejpozdější z nich:
 *  1. odstup od poslední dávky téže látky,
 *  2. odstup od poslední dávky jiné látky (střídání),
 *  3. maximální počet dávek za klouzavých 24 hodin,
 *  4. maximální denní dávku v mg za klouzavých 24 hodin (musí se vejít aspoň
 *     minimální jednotlivá dávka).
 *
 * Klouzavé okno 24 h je záměrně přísnější než kalendářní den.
 */
export function nextDose(
  substance: Substance,
  doses: DoseEvent[],
  weightKg: number,
  rules: Rules,
  now: number,
): NextDose {
  const past = doses.filter((d) => d.at <= now).sort((a, b) => a.at - b.at);
  const same = past.filter((d) => d.substance === substance.id);
  const other = past.filter((d) => d.substance !== substance.id);
  const range = doseRange(substance, weightKg);

  const constraints: { reason: BlockReason; at: number }[] = [];

  const lastSame = same[same.length - 1];
  if (lastSame) {
    constraints.push({ reason: 'same-interval', at: lastSame.at + substance.minIntervalHours * HOUR });
  }

  const lastOther = other[other.length - 1];
  if (lastOther) {
    constraints.push({
      reason: 'other-interval',
      at: lastOther.at + rules.minHoursBetweenDifferentSubstances * HOUR,
    });
  }

  // Dávky, které budou v okně 24 h i v okamžiku příští dávky. Počítáme vůči "now",
  // což je pro budoucí čas konzervativní – dávky z okna postupně vypadávají.
  const window = same.filter((d) => d.at > now - DAY);

  if (window.length >= substance.maxDosesPerDay) {
    // Musí vypadnout tolik nejstarších dávek, aby se uvolnilo jedno místo.
    const mustExpire = window[window.length - substance.maxDosesPerDay]!;
    constraints.push({ reason: 'daily-count', at: mustExpire.at + DAY });
  }

  const givenLast24hMg = window.reduce((sum, d) => sum + d.mg, 0);
  let running = givenLast24hMg;
  if (range.maxDailyMg - running < range.minMg) {
    for (const d of window) {
      running -= d.mg;
      if (range.maxDailyMg - running >= range.minMg) {
        constraints.push({ reason: 'daily-amount', at: d.at + DAY });
        break;
      }
    }
  }

  const blocking = constraints.filter((c) => c.at > now);
  const availableAt = blocking.reduce((max, c) => Math.max(max, c.at), now);

  return {
    substance: substance.id,
    availableAt,
    availableNow: blocking.length === 0,
    blockedBy: blocking.map((c) => c.reason),
    givenLast24hMg,
    remainingDailyMg: Math.max(0, range.maxDailyMg - givenLast24hMg),
    dosesLast24h: window.length,
  };
}

/** Přehled pro všechny látky, seřazený podle toho, co lze podat nejdříve. */
export function nextDoses(
  substances: Substance[],
  doses: DoseEvent[],
  weightKg: number,
  rules: Rules,
  now: number,
): NextDose[] {
  return substances
    .map((s) => nextDose(s, doses, weightKg, rules, now))
    .sort((a, b) => a.availableAt - b.availableAt);
}

const REASON_TEXT: Record<BlockReason, string> = {
  'same-interval': 'odstup od poslední dávky téže látky',
  'other-interval': 'odstup od dávky jiné látky',
  'daily-count': 'maximální počet dávek za 24 hodin',
  'daily-amount': 'maximální denní dávka',
};

export function reasonText(reason: BlockReason): string {
  return REASON_TEXT[reason];
}
