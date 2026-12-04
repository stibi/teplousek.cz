import { describe, expect, it } from 'vitest';
import { doseRange, eligibility, productDose } from './dose.ts';
import { DAY, HOUR, nextDose, nextDoses } from './schedule.ts';
import type { DoseEvent, Product, Rules, Substance } from './types.ts';

// Testy používají vlastní pevná data, aby nezávisela na úpravách reálných hodnot.
const para: Substance = {
  id: 'paracetamol',
  name: 'Paracetamol',
  doseMgPerKg: { min: 10, max: 15 },
  minIntervalHours: 6,
  maxDosesPerDay: 4,
  maxDailyMgPerKg: 60,
  caps: [
    { fromKg: 0, maxSingleMg: 500, maxDailyMg: 3000 },
    { fromKg: 50, exclusive: true, maxSingleMg: 1000, maxDailyMg: 4000 },
  ],
  minAgeMonths: 3,
  minWeightKg: 3,
  warnings: [],
  sources: [],
};
const ibu: Substance = {
  id: 'ibuprofen',
  name: 'Ibuprofen',
  doseMgPerKg: { min: 5, max: 10 },
  minIntervalHours: 6,
  maxDosesPerDay: 3,
  maxDailyMgPerKg: 30,
  caps: [{ fromKg: 0, maxSingleMg: 400, maxDailyMg: 1200 }],
  minAgeMonths: 3,
  minWeightKg: 5,
  warnings: [],
  sources: [],
};
const rules: Rules = {
  minHoursBetweenDifferentSubstances: 3,
  feverThresholdC: 38,
  highFeverC: 40,
  sources: [],
};

const syrup = (mgPerMl: number, substance: Substance): Product => ({
  id: 's',
  name: 'Sirup',
  substance: substance.id,
  form: 'suspension',
  strength: { kind: 'perMl', mgPerMl },
  sources: [],
});
const units = (mgPerUnit: number, divisible: boolean, maxUnits: number): Product => ({
  id: 'u',
  name: 'Kus',
  substance: 'paracetamol',
  form: divisible ? 'tablet' : 'suppository',
  strength: { kind: 'perUnit', mgPerUnit, divisible, maxUnits },
  sources: [],
});

describe('doseRange', () => {
  it('počítá podle hmotnosti', () => {
    expect(doseRange(para, 12)).toEqual({
      minMg: 120,
      maxMg: 180,
      maxDailyMg: 720,
      maxSingleMg: 500,
      capped: false,
    });
  });

  it('nepřekročí stropy v mg platné pro hmotnostní pásmo', () => {
    expect(doseRange(para, 80)).toEqual({
      minMg: 800,
      maxMg: 1000,
      maxDailyMg: 4000,
      maxSingleMg: 1000,
      capped: true,
    });
    expect(doseRange(para, 120).minMg).toBe(1000);
    // 45 kg: 450–675 mg, ale do 50 kg strop 500 mg a 3000 mg/den
    expect(doseRange(para, 45)).toMatchObject({ minMg: 450, maxMg: 500, maxDailyMg: 2700, capped: true });
    // přesně 50 kg ještě patří do nižšího pásma (exclusive), 50,5 kg už ne
    expect(doseRange(para, 50)).toMatchObject({ minMg: 500, maxMg: 500, maxDailyMg: 3000 });
    expect(doseRange(para, 50.5)).toMatchObject({ maxMg: 757.5, maxDailyMg: 3030 });
  });
});

describe('productDose – tekutiny', () => {
  it('přepočítá mg na ml a zaokrouhlí dovnitř rozsahu', () => {
    // 12 kg, 24 mg/ml: 120–180 mg = 5–7,5 ml
    expect(productDose(syrup(24, para), para, 12)).toEqual({
      kind: 'liquid',
      minMl: 5,
      maxMl: 7.5,
      minMg: 120,
      maxMg: 180,
    });
  });

  it('nikdy nezaokrouhlí nad maximum ani pod minimum', () => {
    for (let w = 3; w <= 60; w += 0.5) {
      for (const [sub, c] of [[para, 24], [ibu, 20], [ibu, 40]] as const) {
        const d = productDose(syrup(c, sub), sub, w);
        const r = doseRange(sub, w);
        expect(d.kind).toBe('liquid');
        if (d.kind !== 'liquid') continue;
        expect(d.maxMg).toBeLessThanOrEqual(r.maxMg + 1e-6);
        // Pod minimum smí jen o méně než jeden krok odměrky (0,1 ml) u dávky omezené stropem.
        expect(d.minMg).toBeGreaterThan(r.minMg - 0.1 * c);
        expect(d.minMl).toBeLessThanOrEqual(d.maxMl);
      }
    }
  });

  it('dávku omezenou stropem zaokrouhlí dolů', () => {
    // 55 kg, fixture: 550–825 mg -> ale 50 kg: 500–500 mg = 20,83 ml -> 20,8 ml
    expect(productDose(syrup(24, para), para, 50)).toMatchObject({ minMl: 20.8, maxMl: 20.8, maxMg: 499.2 });
  });

  it('u malých objemů přejde na krok 0,1 ml', () => {
    // 5 kg, ibuprofen 40 mg/ml: 25–50 mg = 0,625–1,25 ml
    expect(productDose(syrup(40, ibu), ibu, 5)).toMatchObject({ minMl: 1, maxMl: 1 });
    // 3 kg, 40 mg/ml: 15–30 mg = 0,375–0,75 ml -> 0,5 ml
    expect(productDose(syrup(40, ibu), ibu, 3)).toMatchObject({ minMl: 0.5, maxMl: 0.5 });
    // 2,2 kg, 40 mg/ml: 11–22 mg = 0,275–0,55 ml -> 0,5 ml
    expect(productDose(syrup(40, ibu), ibu, 2.2)).toMatchObject({ minMl: 0.5, maxMl: 0.5 });
    // 1,5 kg: 0,1875–0,375 ml -> krok 0,1
    expect(productDose(syrup(40, ibu), ibu, 1.5)).toMatchObject({ minMl: 0.2, maxMl: 0.3 });
  });
});

describe('productDose – kusové formy', () => {
  it('vybere čípek, který se vejde do rozsahu', () => {
    // 8 kg: 80–120 mg
    expect(productDose(units(100, false, 1), para, 8)).toEqual({
      kind: 'units',
      units: 1,
      mg: 100,
      mgPerKg: 12.5,
    });
  });

  it('odmítne příliš silný a příliš slabý přípravek', () => {
    expect(productDose(units(500, false, 1), para, 8)).toEqual({ kind: 'unsuitable', reason: 'too-strong' });
    expect(productDose(units(100, false, 1), para, 30)).toEqual({ kind: 'unsuitable', reason: 'too-weak' });
  });

  it('dělitelné tablety počítá po půlkách a bere největší vhodný počet', () => {
    // 30 kg: 300–450 mg, tablety 500 mg dělitelné -> žádná půlka (250) ani celá (500) nesedí
    expect(productDose(units(500, true, 2), para, 30)).toEqual({ kind: 'unsuitable', reason: 'no-fit' });
    // 40 kg: 400–500 mg (strop) -> 1 tableta
    expect(productDose(units(500, true, 2), para, 40)).toMatchObject({ units: 1, mg: 500 });
    // 20 kg: 200–300 mg -> půl tablety
    expect(productDose(units(500, true, 2), para, 20)).toMatchObject({ units: 0.5, mg: 250 });
    // 70 kg: 700–1000 mg -> 2 tablety
    expect(productDose(units(500, true, 2), para, 70)).toMatchObject({ units: 2, mg: 1000 });
  });
});

describe('eligibility', () => {
  it('hlídá hmotnost a věk látky i přípravku', () => {
    expect(eligibility(ibu, undefined, 4, undefined).ok).toBe(false);
    expect(eligibility(ibu, undefined, 6, 2).ok).toBe(false);
    expect(eligibility(ibu, undefined, 6, 4).ok).toBe(true);
    expect(eligibility(ibu, undefined, 6, undefined).ok).toBe(true);
    const tablet: Product = { ...units(400, false, 1), substance: 'ibuprofen', minAgeMonths: 144 };
    const e = eligibility(ibu, tablet, 30, 96);
    expect(e.ok).toBe(false);
    expect(e.problems[0]).toContain('12 let');
    const supp: Product = { ...units(125, false, 1), substance: 'ibuprofen', minWeightKg: 12.5, maxWeightKg: 20.5 };
    expect(eligibility(ibu, supp, 12, undefined).ok).toBe(false);
    expect(eligibility(ibu, supp, 15, undefined).ok).toBe(true);
    expect(eligibility(ibu, supp, 21, undefined).problems[0]).toContain('do 20,5 kg');
  });
});

describe('nextDose', () => {
  const t0 = Date.UTC(2026, 0, 10, 8, 0);
  const dose = (hours: number, substance: Substance, mg: number): DoseEvent => ({
    at: t0 + hours * HOUR,
    substance: substance.id,
    mg,
  });

  it('bez záznamů lze podat hned', () => {
    const n = nextDose(para, [], 12, rules, t0);
    expect(n.availableNow).toBe(true);
    expect(n.availableAt).toBe(t0);
    expect(n.remainingDailyMg).toBe(720);
  });

  it('hlídá odstup od téže látky', () => {
    const n = nextDose(para, [dose(0, para, 150)], 12, rules, t0 + 2 * HOUR);
    expect(n.availableNow).toBe(false);
    expect(n.availableAt).toBe(t0 + 6 * HOUR);
    expect(n.blockedBy).toEqual(['same-interval']);
  });

  it('hlídá odstup od jiné látky při střídání', () => {
    const doses = [dose(0, para, 150)];
    const early = nextDose(ibu, doses, 12, rules, t0 + 1 * HOUR);
    expect(early.availableAt).toBe(t0 + 3 * HOUR);
    expect(early.blockedBy).toEqual(['other-interval']);
    expect(nextDose(ibu, doses, 12, rules, t0 + 3 * HOUR).availableNow).toBe(true);
  });

  it('hlídá maximální počet dávek za 24 hodin', () => {
    const doses = [dose(0, ibu, 60), dose(6, ibu, 60), dose(12, ibu, 60)];
    const n = nextDose(ibu, doses, 12, rules, t0 + 19 * HOUR);
    // Odstup 6 h je splněn v 18:00, ale 3 dávky za 24 h -> až po vypadnutí první.
    expect(n.availableAt).toBe(t0 + DAY);
    expect(n.blockedBy).toEqual(['daily-count']);
    expect(n.dosesLast24h).toBe(3);
  });

  it('hlídá denní maximum v mg', () => {
    // 12 kg: max 720 mg/den, min. dávka 120 mg. Podáno 3× 220 = 660 -> zbývá 60 mg.
    const doses = [dose(0, para, 220), dose(6, para, 220), dose(12, para, 220)];
    const n = nextDose(para, doses, 12, rules, t0 + 19 * HOUR);
    expect(n.remainingDailyMg).toBe(60);
    expect(n.blockedBy).toEqual(['daily-amount']);
    expect(n.availableAt).toBe(t0 + DAY);
  });

  it('ignoruje dávky starší než 24 hodin a budoucí záznamy', () => {
    const doses = [dose(-30, para, 180), dose(5, para, 180)];
    const n = nextDose(para, doses, 12, rules, t0);
    expect(n.availableNow).toBe(true);
    expect(n.givenLast24hMg).toBe(0);
  });

  it('nextDoses řadí podle nejbližší dostupnosti', () => {
    const list = nextDoses([para, ibu], [dose(0, para, 150)], 12, rules, t0 + 1 * HOUR);
    expect(list.map((n) => n.substance)).toEqual(['ibuprofen', 'paracetamol']);
  });
});
