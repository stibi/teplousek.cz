import { expect, test } from './fixtures.ts';

// Brána (worker/gate.ts) v režimu "testing", jak ji spouští wrangler dev: nejdřív
// upozornění o zkušebním provozu, po potvrzení stránka, kterou návštěvník chtěl.

test('the consent page comes first and leads to the requested page', async ({ page }) => {
  await page.goto('/denik/');
  await expect(page.getByRole('heading', { name: 'Web je ve zkušebním provozu' })).toBeVisible();

  await page.getByRole('button', { name: 'Rozumím a chci pokračovat' }).click();

  await expect(page).toHaveURL(/\/denik\/$/);
  await expect(page.getByRole('heading', { name: 'Pro koho deník povedeme?' })).toBeVisible();

  // Potvrzení platí i pro další stránky.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Web je ve zkušebním provozu' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Správná dávka' })).toBeVisible();
});

test('the privacy page opens before the notice is accepted', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Jak zacházíme s údaji' }).click();
  await expect(page).toHaveURL(/\/soukromi\/$/);
  await expect(page.getByRole('heading', { name: 'Web je ve zkušebním provozu' })).toHaveCount(0);
});
