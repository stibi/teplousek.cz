import { describe, expect, it } from 'vitest';
import { arcPath, clockAngle, dayPrefix, headline, polar, ringFor } from './clock.ts';
import type { NextDose } from './domain/types.ts';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
/** Místní čas, aby testy nezávisely na časovém pásmu stroje. */
const at = (h: number, m = 0, day = 14) => new Date(2026, 11, day, h, m).getTime();

const advice = (over: Partial<NextDose>): NextDose => ({
  substance: 'paracetamol',
  availableAt: at(3),
  availableNow: true,
  blockedBy: [],
  givenLast24hMg: 0,
  remainingDailyMg: 1000,
  dosesLast24h: 0,
  ...over,
});

describe('clockAngle', () => {
  it('puts twelve, three, six and nine at the quarters', () => {
    expect(clockAngle(at(0))).toBe(0);
    expect(clockAngle(at(12))).toBe(0);
    expect(clockAngle(at(3))).toBe(90);
    expect(clockAngle(at(18))).toBe(180);
    expect(clockAngle(at(21))).toBe(270);
  });

  it('moves half a degree per minute', () => {
    expect(clockAngle(at(3, 42))).toBe(111);
  });
});

describe('polar and arcPath', () => {
  it('measures angles clockwise from twelve', () => {
    expect(polar(100, 100, 50, 0)).toEqual([100, 50]);
    expect(polar(100, 100, 50, 90)).toEqual([150, 100]);
    expect(polar(100, 100, 50, 180)).toEqual([100, 150]);
  });

  it('uses the large-arc flag only past half a circle', () => {
    expect(arcPath(100, 100, 50, 0, 90)).toBe('M 100 50 A 50 50 0 0 1 150 100');
    expect(arcPath(100, 100, 50, 0, 270)).toBe('M 100 50 A 50 50 0 1 1 50 100');
  });
});

describe('ringFor', () => {
  const now = at(3, 42);

  it('is empty when the dose can be given now', () => {
    expect(ringFor(now, now)).toEqual({ kind: 'ready' });
    expect(ringFor(now, now - HOUR)).toEqual({ kind: 'ready' });
  });

  it('runs from the hand to the time of the next dose', () => {
    // 1 h 28 min = 44 stupňů
    expect(ringFor(now, at(5, 10))).toEqual({ kind: 'arc', from: 111, sweep: 44 });
  });

  it('crosses twelve o clock without a jump', () => {
    expect(ringFor(at(11), at(13))).toEqual({ kind: 'arc', from: 330, sweep: 60 });
  });

  it('keeps a visible sliver in the last minute', () => {
    const ring = ringFor(now, now + 10 * 1000);
    expect(ring.kind === 'arc' && ring.sweep).toBe(2);
  });

  it('turns into a full ring for waits of twelve hours and more', () => {
    expect(ringFor(now, now + 12 * HOUR)).toEqual({ kind: 'full' });
    expect(ringFor(now, now + 20 * HOUR)).toEqual({ kind: 'full' });
    expect(ringFor(now, now + 12 * HOUR - MIN).kind).toBe('arc');
  });
});

describe('headline', () => {
  it('is idle when nothing was given in 24 hours', () => {
    expect(headline([advice({}), advice({ substance: 'ibuprofen' })])).toEqual({ kind: 'idle' });
  });

  it('lists what can be given now', () => {
    const list = [
      advice({ dosesLast24h: 1 }),
      advice({ substance: 'ibuprofen', availableNow: false, availableAt: at(6) }),
    ];
    expect(headline(list)).toEqual({ kind: 'ready', substances: ['paracetamol'] });
  });

  it('shows the soonest one when everything waits', () => {
    const ibu = advice({ substance: 'ibuprofen', availableNow: false, availableAt: at(5) });
    const list = [advice({ availableNow: false, availableAt: at(7), dosesLast24h: 1 }), ibu];
    expect(headline(list)).toEqual({ kind: 'wait', next: ibu });
  });

  it('has nothing to say when no substance is allowed', () => {
    expect(headline([])).toEqual({ kind: 'none' });
  });
});

describe('dayPrefix', () => {
  it('says tomorrow only after midnight', () => {
    expect(dayPrefix(at(23, 59), at(22))).toBe('');
    expect(dayPrefix(at(1, 0, 15), at(22))).toBe('zítra ');
    expect(dayPrefix(at(1, 0, 16), at(22))).toBe('pozítří ');
  });
});
