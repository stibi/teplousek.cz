import { expect, test } from './fixtures.ts';

// Každá stránka se načte, má nadpis, nehlásí chyby (hlídá fixture) a na šířku telefonu
// nepřetéká do strany.
const PAGES = ['/', '/denik/', '/davkovani/', '/davkovani/prehled/', '/novinky/', '/soukromi/'];

for (const path of PAGES) {
  test(`${path} loads cleanly`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading').first()).toBeVisible();
    // Ostrůvky (Svelte) se vykreslí až po načtení; počkat, než se stránka ustálí.
    await page.waitForLoadState('networkidle');

    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return root.scrollWidth - root.clientWidth;
    });
    expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(0);
  });
}

// Tísňové číslo v patičce (a na úvodní stránce a v radách) jde na telefonu vytočit ťuknutím.
for (const path of ['/', '/davkovani/']) {
  test(`${path} has the emergency number as a call link`, async ({ page }) => {
    await page.goto(path);
    const links = page.getByRole('link', { name: '155', exact: true });
    await expect(links).toHaveCount(2);
    for (const link of await links.all()) await expect(link).toHaveAttribute('href', 'tel:155');
  });
}
