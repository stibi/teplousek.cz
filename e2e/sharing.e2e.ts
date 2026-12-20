import type { BrowserContext, Page } from '@playwright/test';
import { FakeSheets } from '../src/lib/sync/google/fake-sheets.ts';
import { START, addFirstChild, expect, test } from './fixtures.ts';

/** Nahradí Google: přihlášení hned vydá token, výběr vrátí soubor `picked()`, API obslouží `sheets`. */
async function fakeGoogle(context: BrowserContext, sheets: FakeSheets, picked: () => string) {
  await context.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.google = { ...window.google, accounts: { oauth2: {
        hasGrantedAllScopes: () => true,
        initTokenClient: (c) => ({ requestAccessToken: () => setTimeout(() => c.callback({ access_token: 't', expires_in: 3600 })) }),
      } } };`,
    }),
  );
  await context.route('https://apis.google.com/js/api.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.gapi = { load: (_, o) => {
        class View { setMode() { return this; } setFileIds() { return this; } }
        class PickerBuilder {
          build() { return { setVisible: () => this.cb({ action: 'picked', docs: [{ id: ${JSON.stringify(picked())}, url: 'https://docs.google.com/x' }] }) }; }
          setCallback(cb) { this.cb = cb; return this; }
        }
        for (const m of ['setAppId','setDeveloperKey','setOAuthToken','setLocale','setTitle','addView']) PickerBuilder.prototype[m] = function () { return this; };
        window.google.picker = { DocsView: View, PickerBuilder, ViewId: {}, DocsViewMode: {} };
        o.callback();
      } };`,
    }),
  );
  await context.route('https://www.googleapis.com/drive/v3/about**', (route) =>
    route.fulfill({ json: { user: { emailAddress: 'rodic@example.com' } } }),
  );
  await context.route('https://sheets.googleapis.com/**', (route) => {
    const { status, json } = sheets.handle(route.request().url(), route.request().postDataJSON());
    return route.fulfill({ status, json });
  });
}

async function record(page: Page, temperature: string, product?: string) {
  await page.getByLabel('Teplota (°C)').fill(temperature);
  if (product) await page.getByLabel('Podaný lék').selectOption(product);
  await page.getByRole('button', { name: 'Zapsat' }).click();
}

test('sharing stays hidden and loads nothing from Google unless invited', async ({ page }) => {
  const google: string[] = [];
  page.on('request', (r) => /google/.test(new URL(r.url()).hostname) && google.push(r.url()));
  await page.goto('/denik/');
  await addFirstChild(page, 'Anička', '12,5');
  await expect(page.getByText('Sdílení v rodině')).toHaveCount(0);
  expect(google).toEqual([]);
});

test('two phones share a diary; a dose from one blocks the next dose on the other', async ({ page, browser }, testInfo) => {
  const sheets = new FakeSheets();
  const fileId = () => [...sheets.files.keys()][0] ?? '';
  await fakeGoogle(page.context(), sheets, fileId);

  await page.goto('/denik/?sdileni');
  await addFirstChild(page, 'Anička', '12,5');
  await page.getByText('Sdílení v rodině').click();
  await page.getByRole('button', { name: 'Začít sdílet' }).click();
  await expect(page.getByText('✓ Sdílený deník')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('owner.png'), fullPage: true });

  // Druhý telefon už má vlastní Aničku a otevře pozvánku.
  const { baseURL, viewport, userAgent, locale, timezoneId } = testInfo.project.use;
  const other = await browser.newContext({ baseURL, viewport, userAgent, locale, timezoneId });
  const second = await other.newPage();
  const errors: string[] = [];
  second.on('pageerror', (e) => errors.push(e.message));
  await second.route('**/api/e', (route) => route.fulfill({ status: 204 }));
  await second.clock.install({ time: START });
  await fakeGoogle(other, sheets, fileId);
  await second.goto(`/denik/?sdileny=${fileId()}`);
  await addFirstChild(second, 'Anička', '12');
  await record(second, '39,1');
  await second.getByRole('button', { name: 'Připojit se ke sdílenému deníku' }).click();
  await expect(second.getByText('V tomto telefonu už nějaké záznamy jsou')).toBeVisible();
  await second.screenshot({ path: testInfo.outputPath('choice.png'), fullPage: true });
  await second.getByRole('button', { name: 'Přidat je do sdíleného deníku' }).click();
  await expect(second.getByText('✓ Sdílený deník')).toBeVisible();
  // Stejně pojmenované dítě se spojilo.
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Anička');

  await record(second, '38,8', 'paralen-sus');
  await second.clock.runFor(2_000);
  await expect.poll(() => sheets.visible(fileId(), 3).length).toBe(2);

  await page.clock.runFor(31_000);
  const advice = page.locator('#zaznam').getByRole('listitem').filter({ hasText: 'Paracetamol' });
  await expect(advice).toContainText('až v');

  // Zápis po načtení cizích řádků je nesmí smazat.
  await page.getByLabel('Poznámka').fill('spinká');
  await page.getByRole('button', { name: 'Zapsat' }).click();
  await page.clock.runFor(2_000);
  await expect.poll(() => sheets.visible(fileId(), 3).filter((r) => r[0] === 'Anička').length).toBe(3);

  // Přihlášení vyprší: deník varuje, že mu dávky mohou chybět, a po ťuknutí pokračuje.
  await page.evaluate(() => sessionStorage.clear());
  await page.clock.runFor(3 * 60_000);
  await expect(page.getByText('Dávky zapsané na jiném telefonu tu mohou chybět.')).toBeVisible();
  await expect(page.getByText('Jen podle zápisů v tomto telefonu.')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('stale.png'), fullPage: true });
  await page.getByRole('button', { name: 'Načíst z Googlu' }).click();
  await expect(page.getByText('✓ Sdílený deník')).toBeVisible();

  expect(errors).toEqual([]);
  await other.close();
});

test('a second tab does not wipe rows written by the first', async ({ page, context }) => {
  await page.goto('/denik/');
  await addFirstChild(page, 'Anička', '12,5');
  const tab = await context.newPage();
  await tab.route('**/api/e', (route) => route.fulfill({ status: 204 }));
  await tab.goto('/denik/');
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText('Anička');
  await record(page, '38,4');
  await record(tab, '39,2');
  await tab.reload();
  await expect(tab.locator('tr.entry')).toHaveCount(2);
  await tab.close();
});
