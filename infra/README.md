# Infrastruktura a nasazení

Vše, co běží mimo tento repozitář, je popsané kódem:

| Co | Čím | Kde |
|---|---|---|
| Web (Worker `teplousek-cz-website`, doména `teplousek.cz`, její DNS záznam a certifikát) | wrangler | `wrangler.jsonc`, `.github/workflows/website.yml` |
| Přístup k webu před spuštěním | Worker | `worker/gate.ts`, proměnná `ACCESS_MODE` ve `wrangler.jsonc` |
| Zóna na Cloudflare: HTTPS, TLS, HSTS, DNSSEC, `www` → apex, záznamy „doména neposílá poštu“ | Terraform | `infra/cloudflare.tf` |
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

Dokud je ve `wrangler.jsonc` `ACCESS_MODE: "private"`, web pustí jen návštěvníka s platným
klíčem. Bez klíče ukáže stránku „Web zatím připravujeme“ s políčkem pro klíč a odpoví 401.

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
- **Bez nastavených klíčů** se dovnitř nedostane nikdo. To je záměr: první nasazení nikdy
  neotevře web omylem.
- **Vyhledávače:** zamčený web vrací `robots.txt` se zákazem a hlavičku `X-Robots-Tag: noindex`.

Je to ochrana před náhodnými návštěvníky a vyhledávači, ne silné zabezpečení: kdo má odkaz,
může ho poslat dál. Pro neveřejné testování to stačí; na webu nejsou žádná cizí data (deník
zůstává v prohlížeči návštěvníka).

**Spuštění pro veřejnost:** změňte ve `wrangler.jsonc` `ACCESS_MODE` na `"public"` a pushněte.
Brána pak propouští vše a přestane přidávat `noindex`. Před tím v `src/lib/domain/data.ts`
nastavte `DATA_REVIEWED = true` (po lékařské revizi) a přidejte do `public/` vlastní
`robots.txt`.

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

   Zone resources: Specific zone → `teplousek.cz`.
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
7. **Přístupové klíče.** Vygenerujte aspoň jeden (viz výše).
8. **Secrets.** Repozitář → Settings → Secrets and variables → Actions:

   | Secret | Hodnota |
   |---|---|
   | `CLOUDFLARE_ACCOUNT_ID` | ID účtu (přehled zóny, pravý sloupec) |
   | `CLOUDFLARE_API_TOKEN` | Token pro nasazení (6) |
   | `ACCESS_KEYS` | Přístupové klíče (7) |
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
    curl -sI https://teplousek.cz | head -1                 # 401 (zamčeno)
    curl -sI 'https://teplousek.cz/?klic=<klíč>' | head -1  # 302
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

Bránu lze vyzkoušet lokálně: `pnpm build`, do `.dev.vars` napsat
`ACCESS_KEYS=nejaky-dlouhy-testovaci-klic` a spustit `pnpm exec wrangler dev`.

## Další domény

Ostatní domény projektu (antipyretika.cz, kolikdat.cz a další) zatím nikam nevedou. Až bude
rozhodnuto, přidají se jako další zóny s přesměrováním na `teplousek.cz` stejným pravidlem,
jaké má `www`.
