import { productById, substanceById } from '../src/lib/domain/data.ts';
import { productDose } from '../src/lib/domain/dose.ts';
import { amountLabel } from '../src/lib/format.ts';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Očekávané dávky se počítají doménovými funkcemi z data.ts, nikdy se neopisují ručně.
const PRODUCT_ID = 'paralen-sus';
const WEIGHT_KG = 12.5;
const WEIGHT_TEXT = '12,5';

/** Blok s výslednou dávkou („Podejte …“). */
const doseBlock = (page: Page) => page.getByText('Podejte', { exact: true }).locator('..');

function expectedDose(productId: string, weightKg: number): string {
  const product = productById(productId);
  if (!product) throw new Error(`Unknown product ${productId}`);
  const dose = productDose(product, substanceById(product.substance), weightKg);
  if (dose.kind === 'unsuitable') throw new Error(`${productId} is unsuitable for ${weightKg} kg`);
  return amountLabel(product, dose.kind === 'liquid' ? dose.maxMl : dose.units);
}

test('a product and a weight give a dose with its explanation', async ({ page, telemetry }) => {
  const product = productById(PRODUCT_ID)!;
  await page.goto('/');

  const result = page.getByRole('heading', { name: 'Správná dávka' }).locator('..');
  await expect(result).toContainText('Vyberte lék a zadejte váhu.');

  await page.getByRole('tab', { name: 'Sirup' }).click();
  await page.getByRole('button', { name: product.name }).click();
  await expect(page.getByRole('button', { name: 'Vybrat jiný lék' })).toBeVisible();

  await page.getByLabel('Hmotnost dítěte v kilogramech').fill(WEIGHT_TEXT);

  await expect(doseBlock(page)).toContainText(expectedDose(PRODUCT_ID, WEIGHT_KG));
  await expect(page.getByRole('heading', { name: 'Jak jsme dávku spočítali' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Zapsat dávku do deníku' })).toHaveAttribute(
    'href',
    `/denik/?lek=${PRODUCT_ID}`,
  );

  // Hlášení obsahuje jen přípravek a druh výsledku, nikdy váhu ani dávku.
  await expect
    .poll(() => telemetry.map((e) => [e.name, ...e.values]))
    .toEqual(expect.arrayContaining([['calc_product', PRODUCT_ID], ['calc_result', PRODUCT_ID, 'ok']]));
  expect(JSON.stringify(telemetry)).not.toContain(WEIGHT_TEXT);
});

test('the last product and weight are remembered after a reload', async ({ page }) => {
  const product = productById(PRODUCT_ID)!;
  await page.goto('/');
  await page.getByRole('button', { name: product.name }).click();
  await page.getByLabel('Hmotnost dítěte v kilogramech').fill(WEIGHT_TEXT);
  await expect(doseBlock(page)).toContainText(expectedDose(PRODUCT_ID, WEIGHT_KG));

  await page.reload();

  await expect(page.getByLabel('Hmotnost dítěte v kilogramech')).toHaveValue(WEIGHT_TEXT);
  await expect(doseBlock(page)).toContainText(expectedDose(PRODUCT_ID, WEIGHT_KG));
});

test('the weight buttons step by half a kilo', async ({ page }) => {
  await page.goto('/');
  const weight = page.getByLabel('Hmotnost dítěte v kilogramech');
  await weight.fill('10');
  await page.getByRole('button', { name: 'Přidat půl kila' }).click();
  await expect(weight).toHaveValue('10,5');
  await page.getByRole('button', { name: 'Ubrat půl kila' }).click();
  await page.getByRole('button', { name: 'Ubrat půl kila' }).click();
  await expect(weight).toHaveValue('9,5');
});
