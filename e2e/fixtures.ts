import { test as base, expect, type Page } from '@playwright/test';

/**
 * Pevný začátek času pro každý test: deník a hodiny počítají s Date.now(), takže bez
 * toho by výsledky závisely na tom, kdy testy běží. Čas po instalaci dál plyne
 * (page.clock.fastForward ho posune).
 */
export const START = new Date('2026-12-16T10:00:00+01:00').getTime();

/**
 * Každý test běží s pevně nastavenými hodinami a selže, pokud stránka zapíše do konzole
 * chybu nebo vyhodí nezachycenou výjimku.
 */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
      });
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
      await page.clock.install({ time: START });
      await use(errors);
      expect(errors, 'errors in the browser console').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Ve deníku bez dětí vyplní první dítě a uloží ho. */
export async function addFirstChild(page: Page, name: string, weight: string) {
  await expect(page.getByRole('heading', { name: 'Pro koho deník povedeme?' })).toBeVisible();
  await page.getByLabel('Jméno dítěte').fill(name);
  await page.getByLabel('Váha (kg)').fill(weight);
  await page.getByRole('button', { name: 'Uložit dítě' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}
