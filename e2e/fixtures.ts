import { test as base, expect, type Page } from '@playwright/test';
import { EVENT_PATH, validateEvent, type EventName } from '../src/lib/telemetry/events.ts';

/**
 * Pevný začátek času pro každý test: deník a hodiny počítají s Date.now(), takže bez
 * toho by výsledky závisely na tom, kdy testy běží. Čas po instalaci dál plyne
 * (page.clock.fastForward ho posune).
 */
export const START = new Date('2026-12-16T10:00:00+01:00').getTime();

/** Událost, kterou stránka poslala na /api/e (src/lib/telemetry/), už ověřená. */
export type TelemetryEvent = { name: EventName; page: string; values: string[] };

/**
 * Každý test běží s pevně nastavenými hodinami a selže, pokud stránka zapíše do konzole
 * chybu nebo vyhodí nezachycenou výjimku.
 *
 * Hlášení událostí (/api/e) přijímá v produkci brána. astro preview ji nemá, proto tu
 * požadavky odpovídáme místo ní a sbíráme do `telemetry`; událost, kterou by brána
 * zahodila (neprojde validateEvent), test shodí. Projekt `gate` mluví se skutečnou branou.
 */
export const test = base.extend<{ consoleErrors: string[]; telemetry: TelemetryEvent[] }>({
  telemetry: [
    async ({ page }, use, testInfo) => {
      const events: TelemetryEvent[] = [];
      const invalid: string[] = [];
      if (testInfo.project.name !== 'gate') {
        await page.route(`**${EVENT_PATH}`, async (route) => {
          const body = route.request().postData() ?? '';
          let event: TelemetryEvent | null = null;
          try {
            event = validateEvent(JSON.parse(body));
          } catch {
            // neplatný JSON
          }
          if (event) events.push(event);
          else invalid.push(body);
          await route.fulfill({ status: 204 });
        });
      }
      await use(events);
      expect(invalid, 'telemetry events the gate would reject').toEqual([]);
    },
    { auto: true },
  ],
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
