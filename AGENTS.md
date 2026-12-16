# Teploušek – poznámky pro agenty

Přehled projektu a příkazy jsou v README.md, zadání v PROJECT.md.

- UI a obsah jsou česky; kód, identifikátory a commity anglicky, komentáře mohou být česky.
- Všechny lékařské hodnoty patří jen do `src/lib/domain/data.ts` a každá musí mít zdroj.
  Po změně dat spusť `pnpm docs:revize`. Hodnoty nikdy neodhaduj.
- Doménová logika (`src/lib/domain/`) je bez UI a pokrytá testy; testy používají vlastní pevná
  data, ne `data.ts`.
- Svelte 5 (runes). Stránky jsou statické, bez backendu.
- Na vývojové VM bez AVX2 po každém `pnpm add` spusť `node scripts/no-avx2-workaround.mjs`,
  jinak `astro` spadne s "Illegal instruction".
- Nasazení a infrastruktura: infra/README.md. Terraform se z lokálního stroje neaplikuje
  (jen `make plan`), aplikuje merge do `main`. `worker/index.ts` smí exportovat jen handler.
- Na vývojové VM dev server nesleduje změny souborů (limit inotify); po úpravách ho restartuj.
- **E2E testy** (`pnpm test:e2e`, Playwright, popis v README.md): spusť je po změně UI nebo
  chování stránek; nový text či tlačítko, na které testy sahají, může test rozbít. Lokálně jen
  Chromium (WebKit na VM chybí knihovny; ověřit jde v kontejneru
  `mcr.microsoft.com/playwright:v<verze>-noble` s `E2E_WEBKIT=1`). Porty 4399 a 8899;
  `astro preview` pouštěj s `--ignore-lock`, jinak ho Astro u agenta spustí na pozadí a zůstane
  běžet.
- Dokumentace Astro: https://docs.astro.build
- **Novinky** (`/novinky/`): kdo mění něco, co návštěvník uvidí nebo pozná (nová funkce, změna
  chování či textu, oprava chyby, kterou mohl potkat), přidá ve stejné změně soubor
  `src/content/novinky/RRRR-MM-DD-kratky-popis.md` s datem nasazení (frontmatter `date`,
  `title`, pod ním text). Refaktoring, testy, infrastruktura, závislosti a nevydané věci tam
  nepatří. Pište česky, krátce a pro rodiče: co teď může udělat nebo co se zlepšilo, ne jak je to
  udělané (bez technických slov a názvů souborů). Jedna změna = jeden soubor; existující záznamy
  neupravujte, jen opravte zjevnou chybu.
