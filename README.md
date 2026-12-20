# Teploušek

Kalkulačka dávkování léků proti horečce pro děti podle hmotnosti a deník teplot a podaných léků.
Zadání projektu je v [PROJECT.md](PROJECT.md).

> **Pracovní verze.** Hodnoty dávkování zatím neprošly lékařskou revizí. Web nenahrazuje radu
> lékaře ani lékárníka.

## Co umí

- **Kalkulačka** (`/`) – z hmotnosti dítěte spočítá jednotlivou dávku paracetamolu a ibuprofenu
  a přepočítá ji na ml sirupu, čípky nebo tablety konkrétních přípravků.
- **Deník** (`/denik/`) – záznam teplot a podaných léků. „Moje děti“ (jméno, váha, nepovinně
  datum narození) se nastaví jednou a kalkulačka je nabízí také. Každá nemoc má vlastní deník,
  starší jdou otevřít. Nápověda, kdy a co lze podat příště (odstupy, střídání látek, denní
  maximum – počítá se ze všech dávek dítěte za 24 h, i z předchozího deníku), tisk přehledu pro
  lékaře, záloha do souboru. Data zůstávají jen v prohlížeči (localStorage, klíč
  `teplousek.denik.v2`; starší `v1` se při prvním načtení převede a ponechá jako záloha).
- **Jak dávkovat** (`/davkovani/`) – texty o správném dávkování a přehled použitých hodnot se
  zdroji.

## Vývoj

Potřebujete Node 24 a pnpm.

```bash
pnpm install
pnpm dev        # vývojový server
pnpm test       # unit testy doménové logiky
pnpm check      # typová kontrola (Astro + Svelte)
pnpm build      # statický build do dist/
pnpm run ci     # vše výše + zkušební sestavení Workeru, stejně jako v CI
pnpm test:e2e   # end-to-end testy v prohlížeči (Playwright), viz níže
```

### End-to-end testy

Testy v `e2e/` proklikají sestavený web v prohlížeči (Playwright). `pnpm test:e2e` nejdřív
spustí `astro build`, pak sám nastartuje `astro preview` na `127.0.0.1:4399` a `wrangler dev`
s bránou na `127.0.0.1:8899` a po testech je zase zastaví.

Poprvé (a po aktualizaci Playwrightu) je potřeba stáhnout prohlížeč:

```bash
pnpm exec playwright install --only-shell chromium
```

| Projekt | Co testuje |
|---|---|
| `phone-chromium` | Web na telefonu (Pixel 7, Chromium) |
| `phone-webkit` | Web na iPhonu (WebKit) – jen v CI nebo s `E2E_WEBKIT=1`, potřebuje systémové knihovny (`playwright install --with-deps webkit`) |
| `desktop-chromium` | Web na počítači |
| `gate` | Brána před webem (`worker/gate.ts`) v režimu `testing`: upozornění o zkušebním provozu |

```bash
pnpm test:e2e                                # vše (lokálně bez WebKitu)
pnpm exec playwright test --project=gate     # jen jeden projekt (dist/ už musí být sestavený)
pnpm exec playwright test --ui               # interaktivně
pnpm exec playwright show-report             # HTML report posledního běhu
```

Pravidla pro testy:

- Hodiny jsou v každém testu pevně nastavené (`e2e/fixtures.ts`, 16. 12. 2026 10:00 v Praze);
  posun času `page.clock.fastForward`. Test selže i při chybě v konzoli prohlížeče.
- Očekávané dávky a časy se počítají funkcemi z `src/lib/domain/` a daty z `data.ts`, nikdy se
  neopisují čísla.
- Prvky se hledají podle role a viditelného českého textu (`getByRole`, `getByLabel`), ne podle
  CSS tříd.

V CI běží e2e testy jako samostatná úloha workflow `CI` (všechny projekty včetně WebKitu);
při selhání je report se záznamy (trace) ke stažení jako artefakt `playwright-report`.

## Nasazení

Web běží na Cloudflare Workers. Push do `main` ho nasadí automaticky (GitHub Actions), zóna
na Cloudflare a nastavení repozitáře jsou v Terraformu. Dokud web není spuštěný pro veřejnost,
pustí dovnitř jen návštěvníka s odkazem obsahujícím přístupový klíč. Vše včetně prvního
nastavení popisuje [infra/README.md](infra/README.md).

Na x86 CPU bez AVX2 padá nativní Astro kompilátor s „Illegal instruction“. Skript
`scripts/no-avx2-workaround.mjs` (spouští se po `pnpm install`) ho na takovém stroji odpojí
a použije se WASM varianta. Po `pnpm add` ho spusťte ručně.

## Struktura

| Cesta | Obsah |
|---|---|
| `src/lib/domain/data.ts` | Jediný zdroj pravdy: látky, přípravky, pravidla a jejich zdroje |
| `src/lib/domain/dose.ts` | Výpočet dávky a přepočet na přípravek |
| `src/lib/domain/schedule.ts` | Výpočet času další dávky |
| `src/lib/diary/store.ts` | Model dětí a deníků, migrace z v1, úložiště (rozhraní `DiaryStore`, zatím localStorage) |
| `src/lib/sync/` | Synchronizace po záznamech: verze, slučování, rozhraní poskytovatele (Google Sheets, později Office 365) |
| `src/lib/sync/google/` | Poskytovatel Google: přihlášení, výběr souboru, tabulka jako úložiště |
| `src/components/` | Svelte komponenty kalkulačky a deníku |
| `src/pages/` | Stránky (Astro) |
| `src/content/novinky/` | Novinky pro návštěvníky (`/novinky/`), jeden soubor na záznam |
| `e2e/` | End-to-end testy (Playwright), nastavení v `playwright.config.ts` |
| `worker/` | Worker před webem: přístup jen s klíčem, dokud web není veřejný; počítání návštěvnosti |
| `infra/` | Terraform pro Cloudflare a GitHub, návod k nasazení |
| `docs/` | Rešerše a podklady pro lékařskou revizi |

## Sdílení v rodině (Google, zkušebně)

Deník jde sdílet přes tabulku Google ve vlastním účtu uživatele, bez našeho serveru. Dokud
Google aplikaci neschválí, přihlásí se jen testovací uživatelé zapsaní v Google Cloud Console,
proto je sdílení na webu skryté: zapne ho `/denik/?sdileni` nebo pozvánka `/denik/?sdileny=<id>`.

- Projekt v Google Cloud (nastavuje se ručně): povolená Sheets, Drive a Picker API, oprávnění jen
  `drive.file`, klient i klíč omezené na `https://teplousek.cz`. Hodnoty jsou
  v `src/lib/sync/google/config.ts`; nejsou tajné, client secret se nepoužívá.
- Přihlášení platí asi hodinu a obnoví se jen ťuknutím. Do té doby deník varuje, že mu dávky
  z jiného telefonu mohou chybět.
- Na `localhost` přihlášení nefunguje, dokud se tam v konzoli nepovolí. Testy Google nahrazují
  (`src/lib/sync/google/fake-sheets.ts`).

## Obrázky léků

Kalkulačka zatím kreslí u každého léku jen ilustraci balení (`src/components/ProductArt.svelte`).
Skutečnou fotografii přidáte tak, že soubor uložíte do `public/leky/` a u přípravku
v `src/lib/domain/data.ts` vyplníte `image: '/leky/<soubor>'`. Fotky obalů jsou chráněné
autorským právem a ochrannými známkami – použijte vlastní snímky nebo snímky se svolením výrobce.

## Lékařská revize

1. `docs/reserse.md` – rešerše se zdroji.
2. `docs/revize-davkovani.md` – tabulka všech hodnot a vypočtených dávek ke kontrole.
   Generuje se z dat příkazem `pnpm docs:revize`.
3. `docs/revize-texty.md` – jak projít texty a aplikaci.

Po schválení se v `src/lib/domain/data.ts` nastaví `DATA_REVIEWED = true`, čímž zmizí
upozornění „pracovní verze“.

## Licence

Kód pod licencí [MIT](LICENSE). Texty a data (obsah `docs/` a obsahových stránek) pod
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.cs).
