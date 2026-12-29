# Infrastruktura a nasazení

Vše, co běží mimo tento repozitář, je popsané kódem:

| Co | Čím | Kde |
|---|---|---|
| Web (Worker `teplousek-cz-website`, doména `teplousek.cz`, její DNS záznam a certifikát) | wrangler | `wrangler.jsonc`, `.github/workflows/website.yml` |
| Přístup k webu a upozornění o zkušebním provozu | Worker | `worker/gate.ts`, proměnná `ACCESS_MODE` ve `wrangler.jsonc` |
| Počítání návštěvnosti (Workers Analytics Engine) | Worker | `worker/stats.ts`, binding `STATS` ve `wrangler.jsonc` |
| Zóna na Cloudflare: HTTPS, TLS, HSTS, DNSSEC, `www` → apex, záznamy „doména neposílá poštu“, Web Analytics | Terraform | `infra/cloudflare.tf` |
| GitHub repozitář: popis, nastavení, ochrana `main`, Dependabot, prostředí `infra` | Terraform | `infra/github.tf` |

Mimo kód zůstává jen to, co kódem být nemůže nebo nemá: samotná zóna (Terraform ji jen
vyhledá, takže ji nikdy nesmaže), delegace nameserverů u registrátora, API tokeny a hodnoty
secrets v GitHub Actions (jinak by skončily ve stavu Terraformu).

## Jak se co nasazuje

- **Web:** push do `main`, který mění web, spustí workflow `Website`: testy, typová kontrola,
  build a `wrangler deploy`. Ručně: Actions → Website → Run workflow.
- **Infrastruktura:** změny v `infra/` jdou přes pull request. Workflow `Infra` do něj napíše
  plán jako komentář; merge do `main` plán spustí znovu a přesně ten aplikuje. Z notebooku se
  neaplikuje. Co změníte ručně v dashboardu, příští apply vrátí – měňte to tady.
- **CI:** každý push a pull request projde stejnými kontrolami (`pnpm run ci`,
  `infra/scripts/check.sh`).

## Přístup před spuštěním

Před web je předsazený malý Worker (`worker/gate.ts`). Co dělá, určuje `ACCESS_MODE` ve
`wrangler.jsonc`:

| Režim | Kdo se dostane dovnitř |
|---|---|
| `testing` (nastaveno teď) | Každý, kdo potvrdí upozornění o zkušebním provozu. |
| `private` | Jen kdo má platný klíč; potom ještě potvrdí stejné upozornění. |
| `public` | Všichni, bez upozornění. |

Změna režimu = úprava jednoho řádku ve `wrangler.jsonc` a push.

### Upozornění o zkušebním provozu

První, co návštěvník uvidí, je stránka „Web je ve zkušebním provozu“: obsah neprošel
lékařskou revizí, nenahrazuje lékaře ani příbalový leták, použití je na vlastní odpovědnost.
Tlačítko „Rozumím a chci pokračovat“ uloží potvrzení do cookie na 30 dní a vrátí návštěvníka
na stránku, kterou chtěl otevřít. Bez potvrzení se k webu nedostane žádná stránka.

Text je ve `worker/gate.ts` (funkce `consentPage`). Po podstatné změně textu zvyšte tamtéž
`CONSENT_VERSION` – všichni pak upozornění uvidí znovu. Text nepsal právník; než na něj
budete spoléhat, nechte ho zkontrolovat.

### Klíče (režim `private`)

- **Pozvánka** je obyčejný odkaz: `https://teplousek.cz/?klic=<klíč>`. Po otevření si
  prohlížeč klíč zapamatuje na 90 dní (cookie) a odkaz se přesměruje na čistou adresu.
  Funguje i odkaz na podstránku, např. `https://teplousek.cz/denik/?klic=<klíč>`.
- **Klíče** jsou v GitHub secretu `ACCESS_KEYS`, oddělené čárkou nebo novým řádkem; každý
  musí mít aspoň 16 znaků. Nový vygenerujete například takto:

  ```bash
  openssl rand -base64 24 | tr '+/' '-_'
  ```

  Doporučení: jeden klíč pro sebe, jeden pro lékaře, jeden pro ostatní testery. Zrušit
  přístup jedné skupině pak znamená smazat její klíč.
- **Změna klíčů:** upravte secret `ACCESS_KEYS` a spusťte Actions → Website → Run workflow.
  Zrušený klíč přestane platit hned po nasazení, i těm, kdo už ho mají uložený.
- **Bez nastavených klíčů** se v režimu `private` nedostane dovnitř nikdo.

V režimu `testing` se klíče nepoužívají a secret `ACCESS_KEYS` není potřeba.

### Vyhledávače

V režimech `testing` i `private` vrací web `robots.txt` se zákazem a hlavičku
`X-Robots-Tag: noindex`.

Je to ochrana před náhodnými návštěvníky a vyhledávači, ne silné zabezpečení. Na webu nejsou
žádná cizí data (deník zůstává v prohlížeči návštěvníka).

**Spuštění pro veřejnost:** změňte ve `wrangler.jsonc` `ACCESS_MODE` na `"public"` a pushněte.
Brána pak propouští vše a přestane přidávat `noindex`. Před tím v `src/lib/domain/data.ts`
nastavte `DATA_REVIEWED = true` (po lékařské revizi) a přidejte do `public/` vlastní
`robots.txt`.

## Návštěvnost

Zobrazení stránek počítá brána (`worker/stats.ts`) do Workers Analytics Engine, dataset
`teplousek_stats` (binding `STATS` ve `wrangler.jsonc`; vznikne sám při prvním zápisu). Do
prohlížeče se nic nepřidává ani neukládá; brána neukládá IP adresu, User-Agent ani cookies,
jen událost, cestu, zemi, druh zařízení, doménu odkazující stránky a status. Data drží
Analytics Engine 3 měsíce. Návštěvníkům to vysvětluje stránka `/soukromi/`; kdo změní, co se
zapisuje, upraví i ji.

Události: `page` (zobrazení stránky), `consent_shown` a `consent_accepted` (kolik lidí vidí
upozornění o zkušebním provozu a kolik ho potvrdí), `locked` (zamčená stránka v režimu
`private`). Upozornění a zamčenou stránku brána počítá jen u adres, které mohou být stránkou
webu (končí lomítkem): skenery zranitelností zkoušející `/wp-login.php`, `/.env` apod. dostanou
upozornění také, ale do počtů se nedostanou. Po potvrzení upozornění přijde první stránka bez odkazující domény (stránka
upozornění posílá `no-referrer`), zdroj návštěvy je proto vidět u `consent_shown`.

Co lidé na webu dělají, hlásí stránka sama: `track()` ze `src/lib/telemetry/track.ts` pošle
událost na `/api/e` (`navigator.sendBeacon`) a brána ji uloží jako `ui` (sloupce popisuje
`worker/stats.ts`). Brána přijme jen POST z vlastního webu a jen události s údaji ze seznamu
v `src/lib/telemetry/events.ts`; nic z deníku ani zadané hodnoty tam nepatří. Nezachycené
chyby JavaScriptu hlásí `reportErrors()` z `src/layouts/Base.astro`: jen druh chyby, soubor
a řádek, ne text chyby. Na vývojovém serveru (`pnpm dev`) se nic neposílá. Novou událost
přidejte do `events.ts` a popište ji na `/soukromi/`.

Krátký přehled pro telefon (nadpis a pár řádků, bez robotů a pokusů skenerů) vypíše
`pnpm stats:report [dní]` (`scripts/stats-report.ts`); stejné proměnné jako níže. Na vývojové
VM ho každé ráno v 7:30 posílá na iPhone uživatelský systemd timer `teplousek-daily-report`
(mimo repozitář, `~/.local/bin/teplousek-daily-report`).

Čísla vypíše `pnpm stats [dní]` (`scripts/stats.sh`). Potřebuje `CLOUDFLARE_ACCOUNT_ID`
a token jen pro čtení `CLOUDFLARE_STATS_TOKEN`: My Profile → API Tokens → Custom token
„teplousek.cz stats“, Account → **Account Analytics → Read**, jen tento účet. Ten token
patří jen na váš počítač, ne do GitHub secrets.

Vedle toho je zapnuté Cloudflare Web Analytics (`cloudflare_web_analytics_site`
v `infra/cloudflare.tf`): skript, který do stránek přidává sám Cloudflare, měří rychlost
načtení (Core Web Vitals) a zobrazení stránek, bez cookies. Čísla jsou v dashboardu: Analytics
& Logs → Web Analytics. Aplikuje se až poté, co token pro Terraform dostane oprávnění Account
Settings: Edit (První nastavení, krok 4); po prvním nasazení ověřte, že ho Cloudflare do
stránek opravdu přidává i přes bránu: `curl -s -b teplousek_souhlas=1 https://teplousek.cz/ |
grep -c cloudflareinsights` má vrátit 1. Stránka `/soukromi/` ho popisuje. Počty požadavků
celé zóny, včetně robotů, ukazuje Analytics & Logs → HTTP Traffic.

## První nastavení (jednou)

Pořadí je důležité: secrets musí být v repozitáři dřív než první push do `main`, jinak první
běh workflow selže (stačí ho pak spustit znovu).

1. **Zóna.** Cloudflare dashboard → Add a domain → `teplousek.cz` (plán Free). U registrátora
   nastavte nameservery, které Cloudflare ukáže, a počkejte, až bude zóna aktivní. Záznamy,
   které Cloudflare při přidání naimportoval, smažte: na apexu nesmí být A, AAAA ani CNAME,
   jinak wrangler nepřipojí vlastní doménu, a záznamy MX/TXT by kolidovaly s těmi z Terraformu.
2. **Bucket pro stav.** R2 → Create bucket `teplousek-cz-tfstate` (umístění automaticky,
   standardní úložiště).
3. **Klíče ke stavu.** R2 → Manage API tokens → Create Account API token, název
   „teplousek.cz terraform state“: oprávnění **Object Read & Write**, jen pro bucket
   `teplousek-cz-tfstate`. Uschovejte Access Key ID a Secret Access Key.
4. **Cloudflare token pro Terraform.** My Profile → API Tokens → Create Token → Custom token,
   název „teplousek.cz terraform“:

   | Rozsah | Oprávnění | Přístup | K čemu |
   |---|---|---|---|
   | Zone | Zone | Read | Vyhledání zóny |
   | Zone | Zone Settings | Edit | TLS, HTTPS, HSTS |
   | Zone | DNS | Edit | Záznamy a DNSSEC |
   | Zone | Single Redirect | Edit | Přesměrování `www` |
   | Account | Account Settings | Edit | Web Analytics (návštěvnost) |

   Zone resources: Specific zone → `teplousek.cz`. Account resources: jen tento účet.
5. **GitHub token pro Terraform.** Settings → Developer settings → Fine-grained tokens →
   Generate, název „teplousek.cz terraform“, resource owner `stibi`, Only select repositories
   → `teplousek.cz`. Repository permissions: **Administration: Read and write** a
   **Metadata: Read**. Token vyprší; obnovte ho včas.
6. **Cloudflare token pro nasazení webu.** Samostatný Custom token „teplousek.cz deploy“:

   | Rozsah | Oprávnění | Přístup |
   |---|---|---|
   | Account | Workers Scripts | Edit |
   | Account | Account Settings | Read |
   | Zone | Workers Routes | Edit |

   Account resources: jen tento účet. Zone resources: Specific zone → `teplousek.cz`.
7. **Přístupové klíče.** Jen pro režim `private`: vygenerujte aspoň jeden (viz výše).
8. **Secrets.** Repozitář → Settings → Secrets and variables → Actions:

   | Secret | Hodnota |
   |---|---|
   | `CLOUDFLARE_ACCOUNT_ID` | ID účtu (přehled zóny, pravý sloupec) |
   | `CLOUDFLARE_API_TOKEN` | Token pro nasazení (6) |
   | `ACCESS_KEYS` | Přístupové klíče (7); jen pro režim `private` |
   | `TF_CLOUDFLARE_API_TOKEN` | Token pro Terraform (4) |
   | `TF_STATE_ACCESS_KEY_ID` | R2 Access Key ID (3) |
   | `TF_STATE_SECRET_ACCESS_KEY` | R2 Secret Access Key (3) |
   | `TF_GITHUB_TOKEN` | GitHub token (5) |

   Z příkazové řádky: `gh secret set ACCESS_KEYS --repo stibi/teplousek.cz` (hodnotu vložíte
   na výzvu, nezůstane v historii shellu).
9. **První plán lokálně.** `cp infra/.envrc.example infra/.envrc`, vyplnit, `direnv allow`,
   pak `cd infra && make init && make plan`. Plán má ukázat import repozitáře, nové záznamy,
   pravidlo přesměrování a nastavení zóny – a nic ke smazání.
10. **První push.** `git push -u origin main`. Workflow `Infra` aplikuje Terraform, workflow
    `Website` nasadí web. Pokud `Website` doběhne dřív, než je zóna aktivní, spusťte ho
    znovu.
11. **DNSSEC.** Cloudflare zónu podepíše a zveřejní záznamy CDS/CDNSKEY. Registr CZ.NIC si
    je u nepodepsané domény převezme sám zhruba po týdnu sledování a držiteli pošle e-mail;
    nebo KEYSET nastavte hned u registrátora podle `terraform output dnssec_ds_record`. Do té
    doby plán ukazuje `status: "pending" -> "active"`; nic se tím nerozbije.
12. **Kontrola.**

    ```bash
    curl -s https://teplousek.cz | grep -c 'zkušebním provozu'   # 1 (upozornění)
    curl -s https://teplousek.cz/robots.txt                     # Disallow: /
    curl -sI https://www.teplousek.cz/denik/ | head -1      # 301 na apex
    ```

    Po prvním apply lze smazat `infra/imports.tf`.

## Lokální spuštění

```bash
cp infra/.envrc.example infra/.envrc && direnv allow   # a vyplnit infra/.envrc
cd infra
make init
make plan         # -lock=false: lokální plán nedrží zámek stavu
make plan-file    # totéž do dočasného souboru, na obrazovce jen souhrn
make check        # fmt a validate, bez přihlašovacích údajů
```

`make help` vypíše cíle. Cíl pro apply záměrně chybí: aplikuje merge.

Bránu lze vyzkoušet lokálně: `pnpm build` a `pnpm exec wrangler dev`. Pro režim `private`
napište do `.dev.vars` `ACCESS_KEYS=nejaky-dlouhy-testovaci-klic`.

## Další domény

Ostatní domény projektu (antipyretika.cz, kolikdat.cz a další) zatím nikam nevedou. Až bude
rozhodnuto, přidají se jako další zóny s přesměrováním na `teplousek.cz` stejným pravidlem,
jaké má `www`.
