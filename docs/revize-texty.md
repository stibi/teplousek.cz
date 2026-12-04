# Jak projít lékařskou revizi

Cílem je ověřit, že web radí správně a bezpečně. Dokud revize neproběhne, zobrazuje web nahoře
upozornění „Pracovní verze“.

## Co zkontrolovat a v jakém pořadí

| Krok | Kde | Co hledat |
|---|---|---|
| 1 | [revize-otazky.md](revize-otazky.md) | Rozhodnout body, kde se zdroje liší. Odpovědi zapsat pod body. |
| 2 | [revize-davkovani.md](revize-davkovani.md) | Odškrtnout každou hodnotu a tabulku vypočtených dávek. |
| 3 | Stránka `/davkovani/` („Rady“) | Text „Jak správně dávkovat“ – věcná správnost, srozumitelnost, co chybí. |
| 4 | Stránka `/` | Úvodní texty („Co je dobré vědět“, „Kdy hned k lékaři“) a kalkulačka – viz scénáře níže. |
| 5 | Stránka `/denik/` | Deník – viz scénáře níže. |
| 6 | Patička a upozornění | Stačí znění upozornění, že web nenahrazuje lékaře? |

Zdrojové texty stránek jsou v `src/pages/index.astro`, `src/pages/davkovani/index.astro`
a v komponentách `src/components/Calculator.svelte` a `Diary.svelte`. Varování u látek jsou
v `src/lib/domain/data.ts`. Podklady, ze kterých vše vychází, jsou v [reserse.md](reserse.md).

## Scénáře pro kalkulačku

Pro každý zkuste, zda byste dítěti danou dávku sami doporučili.

1. Kojenec 4 kg – aplikace nemá ukázat dávku, jen odkázat na lékaře.
2. Kojenec 6 kg – sirupy a čípky; má se zobrazit upozornění na věk do 3 měsíců.
3. Batole 12,5 kg – hranice mezi čípky Nurofen 60 a 125 mg.
4. Předškolák 18 kg – sirupy, čípky, tablety Paralen 125.
5. Školák 28 kg – stropy ibuprofenu, tablety.
6. Dítě 45 kg a 55 kg – přechod na dávky dospělých.

## Scénáře pro deník

1. Založit dítě (12 kg), zapsat teplotu 38,9 °C a Paralen SUS. Zkontrolovat, kdy deník nabídne
   další paracetamol a kdy ibuprofen.
2. Zkusit zapsat další dávku téže látky po 2 hodinách – deník má varovat.
3. Zapsat 4 dávky paracetamolu během dne – deník má další dávku odložit až po 24 hodinách
   od první.
4. Zapsat vyšší než doporučenou dávku – deník má varovat.
5. Vytisknout přehled – obsahuje vše, co potřebujete u vyšetření?

## Jak předat připomínky

Do souboru `docs/revize-pripominky.md` nebo jako issue na GitHubu. U každé připomínky prosím
uveďte, čeho se týká (hodnota, text, chování aplikace), a pokud možno zdroj.

## Po revizi

1. Zapracovat změny do `src/lib/domain/data.ts` a textů.
2. Spustit `pnpm docs:revize` a `pnpm test`.
3. Nastavit `DATA_REVIEWED = true` – zmizí upozornění „Pracovní verze“.
4. Do README doplnit, kdo a kdy revizi provedl (se souhlasem lékaře).
