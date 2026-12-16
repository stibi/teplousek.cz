import { RULES, SUBSTANCES, productById, substanceById } from '../src/lib/domain/data.ts';
import { productDose } from '../src/lib/domain/dose.ts';
import { nextDose } from '../src/lib/domain/schedule.ts';
import { formatTime, mgOf } from '../src/lib/format.ts';
import { START, addFirstChild, expect, test } from './fixtures.ts';

const PRODUCT_ID = 'paralen-sus';
const WEIGHT_KG = 12.5;

/** Kdy podle doménové logiky půjde látka podat znovu po jedné doporučené dávce v čase `at`. */
function nextAvailable(productId: string, weightKg: number, at: number): number {
  const product = productById(productId)!;
  const substance = substanceById(product.substance);
  const dose = productDose(product, substance, weightKg);
  if (dose.kind === 'unsuitable') throw new Error(`${productId} is unsuitable for ${weightKg} kg`);
  const mg = mgOf(product, dose.kind === 'liquid' ? dose.maxMl : dose.units);
  return nextDose(substance, [{ at, substance: substance.id, mg }], weightKg, RULES, at).availableAt;
}

test('record a temperature and a dose; the next-dose hint follows the clock', async ({ page }) => {
  const product = productById(PRODUCT_ID)!;
  const substance = substanceById(product.substance);
  await page.goto('/denik/');
  await addFirstChild(page, 'Anička', '12,5');

  const entryForm = page.locator('#zaznam');
  const advice = (name: string) => entryForm.getByRole('listitem').filter({ hasText: name });
  for (const s of SUBSTANCES) await expect(advice(s.name)).toContainText('můžete hned');

  await page.getByLabel('Teplota (°C)').fill('38,6');
  await page.getByLabel('Podaný lék').selectOption(PRODUCT_ID);
  // Množství se předvyplní doporučenou dávkou pro váhu dítěte.
  await expect(page.getByLabel(/^Kolik/)).not.toHaveValue('');
  await page.getByRole('button', { name: 'Zapsat' }).click();

  const row = page.getByRole('button', { name: `Upravit záznam z ${formatTime(START)}` });
  await expect(row).toContainText('38,6 °C');
  await expect(row).toContainText(product.name);

  const availableAt = nextAvailable(PRODUCT_ID, WEIGHT_KG, START);
  await expect(advice(substance.name)).toContainText(`až v ${formatTime(availableAt)}`);

  // Data zůstávají v prohlížeči i po obnovení stránky.
  await page.reload();
  await expect(row).toContainText('38,6 °C');
  await expect(advice(substance.name)).toContainText(`až v ${formatTime(availableAt)}`);

  // Po uplynutí odstupu jde látka podat znovu (deník přepočítává každých 30 s).
  await page.clock.fastForward(availableAt - START + 60_000);
  await expect(advice(substance.name)).toContainText('můžete hned');
});

test('the name at the top switches between children', async ({ page }) => {
  await page.goto('/denik/');
  await addFirstChild(page, 'Anička', '12,5');

  await page.getByLabel('Teplota (°C)').fill('38,2');
  await page.getByRole('button', { name: 'Zapsat' }).click();
  await expect(page.getByRole('button', { name: /^Upravit záznam z/ })).toHaveCount(1);

  await page.getByRole('button', { name: '+ další dítě' }).click();
  await expect(page.getByRole('heading', { name: 'Další dítě' })).toBeVisible();
  await page.getByLabel('Jméno dítěte').fill('Bořek');
  await page.getByLabel('Váha (kg)').fill('20');
  await page.getByRole('button', { name: 'Uložit dítě' }).click();

  // Nově přidané dítě je vybrané a má prázdný deník.
  const switcher = page.getByRole('button', { name: /– vybrat jiné dítě$/ });
  await expect(switcher).toHaveAccessibleName('Bořek – vybrat jiné dítě');
  await expect(page.getByRole('button', { name: /^Upravit záznam z/ })).toHaveCount(0);

  await switcher.click();
  await expect(switcher).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: /^Anička/ }).click();

  await expect(switcher).toHaveAccessibleName('Anička – vybrat jiné dítě');
  await expect(switcher).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: /^Upravit záznam z/ })).toContainText('38,2 °C');

  // Výběr přežije obnovení stránky.
  await page.reload();
  await expect(switcher).toHaveAccessibleName('Anička – vybrat jiné dítě');
});

test('a dose link from the calculator preselects the product', async ({ page }) => {
  await page.goto('/denik/');
  await addFirstChild(page, 'Anička', '12,5');
  await page.goto(`/denik/?lek=${PRODUCT_ID}`);
  await expect(page.getByLabel('Podaný lék')).toHaveValue(PRODUCT_ID);
  await expect(page.getByLabel(/^Kolik/)).not.toHaveValue('');
});
