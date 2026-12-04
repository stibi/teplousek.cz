# Podklad pro lékařskou revizi dávkování

> Soubor je generovaný ze `src/lib/domain/data.ts` příkazem `pnpm docs:revize` – needitujte ho ručně.
> Připomínky zapisujte do `docs/revize-pripominky.md` nebo jako issue na GitHubu.

Tyto hodnoty používá kalkulačka i deník. Prosíme o kontrolu každého řádku: je hodnota správná,
bezpečná a odpovídá současné praxi? Rešerše, ze které hodnoty vycházejí, je v `docs/reserse.md`.

## 1. Účinné látky

### Paracetamol

| Parametr | Hodnota | OK? |
|---|---|---|
| Jednotlivá dávka | 10–15 mg/kg | ☐ |
| Minimální odstup mezi dávkami | 6 h | ☐ |
| Maximální počet dávek za 24 h | 4 | ☐ |
| Maximální denní dávka | 60 mg/kg | ☐ |
| Stropy od 0 kg | 500 mg na dávku, 1 500 mg za 24 h | ☐ |
| Stropy od 26 kg | 500 mg na dávku, 2 000 mg za 24 h | ☐ |
| Stropy od 40 kg | 500 mg na dávku, 3 000 mg za 24 h | ☐ |
| Stropy nad 50 kg | 1 000 mg na dávku, 4 000 mg za 24 h | ☐ |
| Bez porady s lékařem od věku | 3 měsíců | ☐ |
| Bez porady s lékařem od hmotnosti | 5 kg | ☐ |

Zobrazovaná varování:

- ☐ Nepodávejte při těžkém onemocnění jater nebo akutním zánětu jater.
- ☐ Nekombinujte s jinými léky, které obsahují paracetamol (např. léky na chřipku a nachlazení).
- ☐ Nepřekračujte doporučenou dávku – vyšší dávky mohou vážně poškodit játra.
- ☐ Čípky nepodávejte při nedávném krvácení z konečníku nebo zánětu konečníku.
- ☐ U dětí s onemocněním jater, ledvin nebo s deficitem G6PD se poraďte s lékařem.

Zdroje: [SPC Paralen SUS 24 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254431/spc), [SPC Panadol pro děti jahoda 24 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0267046/spc), [SPC Paralen 100 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254421/spc), [SPC Paralen 500 mg tablety](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254048/spc)

### Ibuprofen

| Parametr | Hodnota | OK? |
|---|---|---|
| Jednotlivá dávka | 5–10 mg/kg | ☐ |
| Minimální odstup mezi dávkami | 6 h | ☐ |
| Maximální počet dávek za 24 h | 3 | ☐ |
| Maximální denní dávka | 30 mg/kg | ☐ |
| Stropy od 0 kg | 400 mg na dávku, 600 mg za 24 h | ☐ |
| Stropy od 30 kg | 400 mg na dávku, 800 mg za 24 h | ☐ |
| Stropy od 40 kg | 400 mg na dávku, 1 200 mg za 24 h | ☐ |
| Bez porady s lékařem od věku | 3 měsíců | ☐ |
| Bez porady s lékařem od hmotnosti | 5 kg | ☐ |

Zobrazovaná varování:

- ☐ Nepodávejte dítěti, které je dehydratované – zvrací, má průjem nebo odmítá pít. Hrozí poškození ledvin.
- ☐ Nepodávejte při planých neštovicích.
- ☐ Nepodávejte při alergii na ibuprofen, kyselinu acetylsalicylovou nebo jiné protizánětlivé léky.
- ☐ Nepodávejte při žaludečním vředu nebo krvácení do trávicího traktu a při závažném onemocnění srdce, jater nebo ledvin.
- ☐ U dětí s astmatem, alergiemi nebo poruchou srážlivosti krve se poraďte s lékařem.
- ☐ Kojenci 3–5 měsíců: pokud se stav zhorší nebo potíže trvají déle než 24 hodin, vyhledejte lékaře.

Zdroje: [SPC Nurofen pro děti 20 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0237383/spc), [SPC Ibalgin Baby 20 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254306/spc), [SPC Brufen 20 mg/ml sirup](https://prehledy.sukl.cz/dlp/v1/dokumenty/0268914/spc), [SPC Nurofen pro děti 60 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0241119/spc)

## 2. Pravidla deníku

| Pravidlo | Hodnota | OK? |
|---|---|---|
| Minimální odstup mezi dávkami různých látek (střídání) | 4 h | ☐ |
| Teplota, od které se doporučuje podat lék | 38 °C | ☐ |
| Teplota, při které deník doporučí kontaktovat lékaře | 41 °C | ☐ |

Jak deník počítá čas další dávky – lék nabídne, až když platí vše najednou:

1. od poslední dávky téže látky uplynul minimální odstup,
2. od poslední dávky jiné látky uplynul odstup pro střídání,
3. za posledních 24 hodin (klouzavě, ne od půlnoci) nebyl vyčerpán maximální počet dávek,
4. do maximální denní dávky zbývá aspoň nejnižší účinná jednotlivá dávka.

Zdroje: [FN Motol: Horečka u dětí (2025)](https://www.fnmotol.cz/wp-content/uploads/2025/11/horecka.pdf), [SÚKL Infolisty 01/2012: Horečka u dětí](https://sukl.gov.cz/wp-content/uploads/2023/12/Infolisty_leden_horecky_u_deti.pdf), [Ordinace Na Kopci: Jak správně dávkovat antipyretika (2022)](https://ordinacenakopci.cz/wp-content/uploads/2022/04/davkovani-leku-proti-teplote.pdf), [Vitalia.cz: Pozor na dávkování léků na horečku (2025)](https://www.vitalia.cz/clanky/davkovani-leku-proti-horecce/), [NICE NG143: Fever in under 5s](https://www.nice.org.uk/guidance/ng143/chapter/recommendations)

## 3. Přípravky

| Přípravek | Látka | Forma | Síla | Omezení přípravku | Zdroj | OK? |
|---|---|---|---|---|---|---|
| Paralen sirup | Paracetamol | sirup | 24 mg/ml | – | [SPC Paralen SUS 24 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254431/spc) | ☐ |
| Panadol pro děti | Paracetamol | sirup | 24 mg/ml | – | [SPC Panadol pro děti jahoda 24 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0267046/spc) | ☐ |
| Paralen čípky 100 | Paracetamol | čípek | 100 mg | od 7 kg; do 20 kg; nedělit, max. 2 ks na dávku | [SPC Paralen 100 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254421/spc) | ☐ |
| Panadol Baby čípky | Paracetamol | čípek | 125 mg | od 9 kg; do 20 kg; nedělit, max. 2 ks na dávku | [SPC Panadol Baby 125 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0208840/spc) | ☐ |
| Panadol Junior čípky | Paracetamol | čípek | 250 mg | od 15 kg; nedělit, max. 1 ks na dávku | [SPC Panadol Junior 250 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0208841/spc) | ☐ |
| Paralen čípky 500 | Paracetamol | čípek | 500 mg | od 9 let; od 33 kg; nedělit, max. 1 ks na dávku | [SPC Paralen 500 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254420/spc) | ☐ |
| Paralen tablety 125 | Paracetamol | tableta | 125 mg | od 3 let; lze půlit, max. 3 ks na dávku | [SPC Paralen 125 mg tablety](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254422/spc) | ☐ |
| Paralen tablety 500 | Paracetamol | tableta | 500 mg | od 6 let; od 20 kg; lze půlit, max. 2 ks na dávku | [SPC Paralen 500 mg tablety](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254048/spc) | ☐ |
| Nurofen pro děti | Ibuprofen | sirup | 20 mg/ml | – | [SPC Nurofen pro děti 20 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0237383/spc) | ☐ |
| Ibalgin Baby | Ibuprofen | sirup | 20 mg/ml | od 6 kg | [SPC Ibalgin Baby 20 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254306/spc) | ☐ |
| Brufen sirup | Ibuprofen | sirup | 20 mg/ml | – | [SPC Brufen 20 mg/ml sirup](https://prehledy.sukl.cz/dlp/v1/dokumenty/0268914/spc) | ☐ |
| Ibuprofen Dr.Max | Ibuprofen | sirup | 20 mg/ml | – | [SPC Ibuprofen Dr.Max 20 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0218504/spc) | ☐ |
| Inflanor | Ibuprofen | sirup | 20 mg/ml | – | [SPC Inflanor 20 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0274535/spc) | ☐ |
| Nurofen pro děti silný | Ibuprofen | sirup | 40 mg/ml | od 6 let; od 20 kg | [SPC Nurofen pro děti 40 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0238188/spc) | ☐ |
| Inflanor silný | Ibuprofen | sirup | 40 mg/ml | – | [SPC Inflanor 40 mg/ml](https://prehledy.sukl.cz/dlp/v1/dokumenty/0274536/spc) | ☐ |
| Nurofen čípky 60 | Ibuprofen | čípek | 60 mg | od 6 kg; do 12,5 kg; nedělit, max. 1 ks na dávku | [SPC Nurofen pro děti 60 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0241119/spc) | ☐ |
| Nurofen čípky 125 | Ibuprofen | čípek | 125 mg | od 12,5 kg; do 20,5 kg; nedělit, max. 1 ks na dávku | [SPC Nurofen pro děti 125 mg čípky](https://prehledy.sukl.cz/dlp/v1/dokumenty/0238169/spc) | ☐ |
| Ibalgin 200 | Ibuprofen | tableta | 200 mg | od 6 let; nedělit, max. 2 ks na dávku | [SPC Ibalgin 200](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254293/spc) | ☐ |
| Nurofen 200 | Ibuprofen | tableta | 200 mg | od 6 let; od 20 kg; nedělit, max. 2 ks na dávku | [SPC Nurofen 200 mg](https://prehledy.sukl.cz/dlp/v1/dokumenty/0237342/spc) | ☐ |
| Ibalgin 400 | Ibuprofen | tableta | 400 mg | od 12 let; nedělit, max. 1 ks na dávku | [SPC Ibalgin 400](https://prehledy.sukl.cz/dlp/v1/dokumenty/0254299/spc) | ☐ |
| Brufen 400 | Ibuprofen | tableta | 400 mg | od 12 let; od 40 kg; nedělit, max. 1 ks na dávku | [SPC Brufen 400 mg](https://prehledy.sukl.cz/dlp/v1/dokumenty/0266735/spc) | ☐ |

## 4. Vypočtené dávky pro vzorové hmotnosti

Přesně to, co kalkulačka zobrazí. U tekutin je rozsah zaokrouhlen dovnitř povoleného rozmezí
(na 0,5 ml, u velmi malých objemů na 0,1 ml). „–“ znamená, že se přípravek pro danou hmotnost
nenabídne (příliš silný, příliš slabý, nebo mimo hmotnostní limit přípravku).

Tabulka je podle hmotnosti, věková omezení přípravků (viz oddíl 3) se v ní neprojevují.
Kalkulačka je uplatní, pokud rodič zadá věk.

### Paracetamol

| Hmotnost | Dávka | Max. za 24 h (mg) | Paralen sirup (sirup 24 mg/ml) | Panadol pro děti (sirup 24 mg/ml) | Paralen čípky 100 (čípek 100 mg) | Panadol Baby čípky (čípek 125 mg) | Panadol Junior čípky (čípek 250 mg) | Paralen čípky 500 (čípek 500 mg) | Paralen tablety 125 (tableta 125 mg) | Paralen tablety 500 (tableta 500 mg) |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 kg | 40–60 mg | 240 | – | – | – | – | – | – | – | – |
| 6 kg | 60–90 mg | 360 | 2,5–3,5 ml | 2,5–3,5 ml | – | – | – | – | ½ tablety | – |
| 8 kg | 80–120 mg | 480 | 3,5–5 ml | 3,5–5 ml | 1 čípek | – | – | – | – | – |
| 10 kg | 100–150 mg | 600 | 4,5–6 ml | 4,5–6 ml | 1 čípek | 1 čípek | – | – | 1 tableta | – |
| 12 kg | 120–180 mg | 720 | 5–7,5 ml | 5–7,5 ml | – | 1 čípek | – | – | 1 tableta | – |
| 15 kg | 150–225 mg | 900 | 6,5–9 ml | 6,5–9 ml | 2 čípky | – | – | – | 1,5 tablety | – |
| 20 kg | 200–300 mg | 1 200 | 8,5–12,5 ml | 8,5–12,5 ml | 2 čípky | 2 čípky | 1 čípek | – | 2 tablety | ½ tablety |
| 25 kg | 250–375 mg | 1 500 | 10,5–15,5 ml | 10,5–15,5 ml | – | – | 1 čípek | – | 3 tablety | ½ tablety |
| 30 kg | 300–450 mg | 1 800 | 12,5–18,5 ml | 12,5–18,5 ml | – | – | – | – | 3 tablety | – |
| 40 kg | 400–500 mg | 2 400 | 17–20,5 ml | 17–20,5 ml | – | – | – | 1 čípek | – | 1 tableta |
| 50 kg | 500 mg | 3 000 | 20,8 ml | 20,8 ml | – | – | – | 1 čípek | – | 1 tableta |

### Ibuprofen

| Hmotnost | Dávka | Max. za 24 h (mg) | Nurofen pro děti (sirup 20 mg/ml) | Ibalgin Baby (sirup 20 mg/ml) | Brufen sirup (sirup 20 mg/ml) | Ibuprofen Dr.Max (sirup 20 mg/ml) | Inflanor (sirup 20 mg/ml) | Nurofen pro děti silný (sirup 40 mg/ml) | Inflanor silný (sirup 40 mg/ml) | Nurofen čípky 60 (čípek 60 mg) | Nurofen čípky 125 (čípek 125 mg) | Ibalgin 200 (tableta 200 mg) | Nurofen 200 (tableta 200 mg) | Ibalgin 400 (tableta 400 mg) | Brufen 400 (tableta 400 mg) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4 kg | 20–40 mg | 120 | – | – | – | – | – | – | – | – | – | – | – | – | – |
| 6 kg | 30–60 mg | 180 | 1,5–3 ml | 1,5–3 ml | 1,5–3 ml | 1,5–3 ml | 1,5–3 ml | – | 1–1,5 ml | 1 čípek | – | – | – | – | – |
| 8 kg | 40–80 mg | 240 | 2–4 ml | 2–4 ml | 2–4 ml | 2–4 ml | 2–4 ml | – | 1–2 ml | 1 čípek | – | – | – | – | – |
| 10 kg | 50–100 mg | 300 | 2,5–5 ml | 2,5–5 ml | 2,5–5 ml | 2,5–5 ml | 2,5–5 ml | – | 1,5–2,5 ml | 1 čípek | – | – | – | – | – |
| 12 kg | 60–120 mg | 360 | 3–6 ml | 3–6 ml | 3–6 ml | 3–6 ml | 3–6 ml | – | 1,5–3 ml | 1 čípek | – | – | – | – | – |
| 15 kg | 75–150 mg | 450 | 4–7,5 ml | 4–7,5 ml | 4–7,5 ml | 4–7,5 ml | 4–7,5 ml | – | 2–3,5 ml | – | 1 čípek | – | – | – | – |
| 20 kg | 100–200 mg | 600 | 5–10 ml | 5–10 ml | 5–10 ml | 5–10 ml | 5–10 ml | 2,5–5 ml | 2,5–5 ml | – | 1 čípek | 1 tableta | 1 tableta | – | – |
| 25 kg | 125–250 mg | 600 | 6,5–12,5 ml | 6,5–12,5 ml | 6,5–12,5 ml | 6,5–12,5 ml | 6,5–12,5 ml | 3,5–6 ml | 3,5–6 ml | – | – | 1 tableta | 1 tableta | – | – |
| 30 kg | 150–300 mg | 800 | 7,5–15 ml | 7,5–15 ml | 7,5–15 ml | 7,5–15 ml | 7,5–15 ml | 4–7,5 ml | 4–7,5 ml | – | – | 1 tableta | 1 tableta | – | – |
| 40 kg | 200–400 mg | 1 200 | 10–20 ml | 10–20 ml | 10–20 ml | 10–20 ml | 10–20 ml | 5–10 ml | 5–10 ml | – | – | 2 tablety | 2 tablety | 1 tableta | 1 tableta |
| 50 kg | 250–400 mg | 1 200 | 12,5–20 ml | 12,5–20 ml | 12,5–20 ml | 12,5–20 ml | 12,5–20 ml | 6,5–10 ml | 6,5–10 ml | – | – | 2 tablety | 2 tablety | 1 tableta | 1 tableta |
