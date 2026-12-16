import { expect, test } from './fixtures.ts';

// Každá stránka se načte, má nadpis, nehlásí chyby (hlídá fixture) a na šířku telefonu
// nepřetéká do strany.
const PAGES = ['/', '/denik/', '/davkovani/', '/davkovani/prehled/', '/novinky/'];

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
