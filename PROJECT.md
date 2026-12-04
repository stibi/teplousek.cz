# teplousek.cz

Projekt který chci postavit se skládá z webové prezentace a webové aplikace. Řeší správné dávkování antipyretik pro děti a sledování podávání léků, teploty, čas a radí, kdy, jaká a čeho je možná další dávka.

Cílová skupina je české publikum, obojí bude (zatím) jen v české lokalizace, proto i tento text píšu v češtině.

## web

Webová prezentace která popisuje správné dávkování různých typů antipyretik pro děti, tak aby dávka byla správná, bezpečná a účinná.
Řeší to problém oficiálního dávkování z příbalového letáku, který není ideální:

- popisuje dávkování na základě věku, což není správná jednotka, správně je třeba počítat podle váhy dítěte
- výpočer správné dávky může být relativně komplikovaný, když je potřeba spočítat množství například sirupu, kdy emulze obsahuje nějaké množství účinné látky v mg a je potřeba to přepočítat na váhu dítěte
- je taky potřeba brát v potaz maximální denní dávku

Celá tato problematika je na internetu hojně diskutována a medializována, je potřeba udělat výzkum na toto téma, sebrat reference, posbírat data. Dobrý začátek bude doktor Cyril Děckař a jeho příspěvky na toto téma.

Webové prezentace nabídne přehlednou kalkulačku správné dávky, na základě hmotnosti, pro nejrozšířenější léky proti teplotě a jejich účiné látky, taky i formu, od čípků, přes sirupy, po tablety.

Web bude informovat praktickými tipy, jak správně léky podávat.

## sledování teplot

Druhá část projektu je webová aplikace pro sledování teploty pacienta a podávání léků.

Když je malý pacient nemocný a má teploty, je potřeba sledovat teplotu, zapisovat ji a při zvýšené teplotě podat léky.
Všechny tyto informance je velmi dobré zapisovat, z mnoha důvodů. Ten největší je určitě dodržení správného časového odstupu mezi jednotlivými dávkami.
Připadně, správné střídaní leků s různými účinnými látkami.

Při kontrole u lékaře je pak takový vytisknutý přehled dobrá věc pro anamnézu a diagnostiku.

Další přidaná hodnota takové aplikace je hlavně nápověda, kdy je možný čas podání dalšího léku, pokud je potřeba a jakého, s jakou účinnou látkou.

Aplikace taky podporuje více pacientů, pokud onemocní vícero dětí najednou.

Celé je to jednoduchá a přehledná editovatelná tabulka, primárně používaná z browseru mobilu, ale fungující i na desktopu.

Ohledně úložiště pro tato data - v první verzi pravděpodobně lokální storage browseru. Později bych chtěl dát možnost integrovat cloudové spreadsheety, google docs, office365 a podobné.

## technikálie

Vše by mělo běžet na Cloudflare a jejich technologiích. Je potřeba vybrat, co se hodí a co se použije a jak.

Pro projekt mám několik domén, ještě jsem se nerozhodl, na které / kterých to ve finále bude:

- antipyretika.cz
- zhavevystrely.cz
- teplousek.cz
- kdyzase.cz
- kolikdat.cz
- dalsidavka.cz
- hlidacteploty.cz
- kolikma.cz
- teplotnik.cz

Celý projekt bude open-source, na githubu.

