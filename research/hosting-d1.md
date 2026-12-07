# Hosting en synchronisatie: app + D1 op Cloudflare met reislink

Onderzoek voor ticket #22 (kaart #21). Peildatum 7 december 2026. Alle feiten komen uit de Cloudflare-documentatie (links per punt). Wat ik niet kon bevestigen staat onder "Niet geverifieerd". Dit is planning: er is geen applicatiecode geschreven.

## Aanbeveling in het kort

Eén **Worker met static assets** (geen Pages) en één **D1-database**, allemaal op het gratis plan.

- De Worker draait alleen voor `/api/*`. Al het andere (index.html, campings.json, foto's) komt rechtstreeks uit de static assets en is gratis en onbeperkt.
- De **reislink** is een willekeurige token van 128 bit in het **fragment** van de URL (`https://…/#r=<token>`). Het fragment gaat nooit naar de server, dus niet in logs of linkpreviews. De app stuurt de token als `Authorization`-header naar `/api/*`.
- **Live** = polling elke ~10 seconden op één revisienummer per reis, met pauze als de tab op de achtergrond staat. Geen WebSockets.
- **Deploy** zonder buildstap: `wrangler.jsonc` + een map `worker/` + een `.assetsignore` in de repo-root, en `npx wrangler deploy`. Git-koppeling (Workers Builds) kan later, zonder buildcommando.
- **Kosten**: 0 euro. Voor twee telefoons zit het gebruik op ruwweg 1-6% van de gratis daglimieten.

## 1. Pages of Workers static assets?

Kies **Workers met static assets**.

- Cloudflare zegt voor nieuwe projecten: "for new static sites and full-stack applications, start with Cloudflare Workers". Pages wordt niet als deprecated bestempeld, maar de docs sturen nieuwe projecten naar Workers ([Pages-overzicht](https://developers.cloudflare.com/pages/), [migratiegids Pages naar Workers](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)).
- Eén eenheid (assets + API + D1-binding) in één config in plaats van aparte Pages Functions.
- Asset-verzoeken zijn gratis en onbeperkt; alleen verzoeken die het Worker-script aanroepen tellen mee ([Billing and limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)).
- Alleen Pages kan custom domains buiten een Cloudflare-zone; dat hebben we niet nodig (we gebruiken de `workers.dev`-URL).

Configuratie-ingrediënten ([Wrangler-config](https://developers.cloudflare.com/workers/wrangler/configuration/), [Static assets](https://developers.cloudflare.com/workers/static-assets/)):

```jsonc
{
  "name": "vakantiezoeker",
  "main": "worker/index.mjs",
  "compatibility_date": "2026-12-07",
  "workers_dev": true,
  "assets": {
    "directory": ".",
    "binding": "ASSETS",
    "run_worker_first": ["/api/*"]
  },
  "d1_databases": [
    { "binding": "DB", "database_name": "vakantiezoeker", "database_id": "<ID>", "migrations_dir": "migrations" }
  ]
}
```

Dit is een schets uit de voorbeeldconfig van de docs, niet getest. `run_worker_first` met een array laat de Worker alleen draaien voor de genoemde routes; alle andere paden gaan direct naar de assets ([Binding](https://developers.cloudflare.com/workers/static-assets/binding/)).

### Valkuil: de repo heeft geen `public/`-map

De statische bestanden staan in de repo-root, naast `server.mjs`, `scripts/`, `tests/`, `AGENTS.md` en straks `wrangler.jsonc`. Met `directory: "."` zou Wrangler al die bestanden als openbare assets uploaden. Oplossing zonder verhuizing: een `.assetsignore` in de root (gitignore-syntaxis; Wrangler slaat de regels over bij upload, [Binding](https://developers.cloudflare.com/workers/static-assets/binding/)) met o.a. `server.mjs`, `scripts/`, `tests/`, `worker/`, `migrations/`, `wrangler.jsonc`, `package*.json`, `node_modules/`, `AGENTS.md`, `README.md`, `.github/`, `research/`. Dat houdt `server.mjs`, de README-commando's en de relatieve paden ongemoeid. Verhuizen naar `public/` breekt `server.mjs` en tests en is voor dit doel overbodig. Risico van de uitsluitlijst: een vergeten bestand wordt publiek. Controleer de upload-lijst bij de eerste deploy.

Limieten voor assets: 20.000 bestanden per versie, 25 MiB per bestand ([Workers-limieten](https://developers.cloudflare.com/workers/platform/limits/)). De repo (foto's 2,8 MB, campings.json 476 KB) zit er ver onder.

## 2. Kosten

Gratis plan ([D1-prijzen](https://developers.cloudflare.com/d1/platform/pricing/), [Workers-limieten](https://developers.cloudflare.com/workers/platform/limits/), [D1-limieten](https://developers.cloudflare.com/d1/platform/limits/)):

| Onderdeel | Gratis limiet | Ons gebruik (2 telefoons, schatting) |
|---|---|---|
| Worker-verzoeken | 100.000 per dag | poll elke 10 s, 8 uur open = ~5.800 per dag |
| Static assets | gratis, onbeperkt | n.v.t. |
| Worker CPU | 10 ms per verzoek (wachttijd op D1 telt niet) | een simpele query past |
| D1 rijen gelezen | 5 miljoen per dag | poll leest 1 rij; volledige staat (~200 rijen) alleen bij wijziging |
| D1 rijen geschreven | 100.000 per dag | alle 63 campings swipen door twee personen: enkele honderden |
| D1 opslag | 500 MB per database, 5 GB per account | KB's |
| D1-queries per Worker-aanroep | 50 | 1-3 |

Bij overschrijding van de dagelijkse limiet krijg je fouten (reset om 00:00 UTC). Voor een gezin dat ±7 weken een beslissing neemt is dat niet realistisch. Geen betaald plan nodig.

## 3. Minimaal schema

Principe: **elke deelnemer schrijft alleen eigen rijen**, dan zijn er geen schrijfconflicten tussen de twee telefoons. Gedeelde dingen (dealbreakers, gewichten) zijn per sleutel "laatste schrijver wint". Elke schrijfactie verhoogt `reis.rev` in dezelfde `db.batch()`; een batch is één atomaire transactie ([D1 Worker API](https://developers.cloudflare.com/d1/worker-api/d1-database/)).

Schets, geen definitief ontwerp (de domeinkeuzes horen bij de andere tickets):

```sql
CREATE TABLE reis (
  id TEXT PRIMARY KEY,          -- de token uit de reislink
  rev INTEGER NOT NULL DEFAULT 0,
  aangemaakt TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE deelnemer (
  reis_id TEXT NOT NULL REFERENCES reis(id),
  id TEXT NOT NULL,             -- client-gegenereerd, in localStorage
  naam TEXT NOT NULL,
  PRIMARY KEY (reis_id, id)
);
CREATE TABLE oordeel (          -- like / nee / tip, per deelnemer per camping
  reis_id TEXT NOT NULL, deelnemer_id TEXT NOT NULL, camping_id TEXT NOT NULL,
  soort TEXT NOT NULL, notitie TEXT, tijd TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (reis_id, deelnemer_id, camping_id)
);
CREATE TABLE duel (             -- uitslag per paar, per deelnemer
  reis_id TEXT NOT NULL, deelnemer_id TEXT NOT NULL,
  camping_a TEXT NOT NULL, camping_b TEXT NOT NULL, keuze TEXT NOT NULL,
  PRIMARY KEY (reis_id, deelnemer_id, camping_a, camping_b)
);
CREATE TABLE instelling (       -- dealbreakers en gewichten, gedeeld per reis
  reis_id TEXT NOT NULL, sleutel TEXT NOT NULL, waarde TEXT NOT NULL,
  PRIMARY KEY (reis_id, sleutel)
);
```

Het API-oppervlak kan klein blijven: `POST /api/reizen` (maakt reis + token), `GET /api/reis/rev`, `GET /api/reis` (volledige staat), `PUT /api/reis/oordeel|duel|instelling`. De campinggegevens blijven in `campings.json` (statisch); D1 bevat alleen keuzes die naar een `camping_id` verwijzen.

Migraties: `wrangler d1 migrations create` en `apply`, SQL-bestanden in `migrations/` ([Migraties](https://developers.cloudflare.com/d1/reference/migrations/), [D1-commando's](https://developers.cloudflare.com/workers/wrangler/commands/d1/)). `apply` met `--local` gebruikt de lokale kopie voor `wrangler dev`, `--remote` de echte database; `apply` maakt eerst een back-up.

## 4. Live synchronisatie

**Aanbevolen: polling op een revisienummer.** Elke 10 s `GET /api/reis/rev` (1 rij lezen); alleen als `rev` is gewijzigd de volledige staat ophalen. Pauzeer bij `document.hidden`. Ook direct na een eigen schrijfactie en bij terugkeren naar de tab verversen. Resultaat: de tweede telefoon ziet een tip of like binnen ~10 s, zonder nieuwe infrastructuur.

**Alternatief (upgrade-pad): één Durable Object per reis met WebSocket.** Echt live, en op het gratis plan beschikbaar, maar alleen de SQLite-variant, met o.a. 100.000 verzoeken en 100.000 rijen schrijven per dag. Met de Hibernation-API worden idle objecten niet op duur gefactureerd en tellen 100 inkomende berichten als 5 verzoeken ([DO-prijzen](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Het is een tweede opslaglaag naast of in plaats van D1, met extra concepten en meer code. Pas overwegen als 10 seconden vertraging echt stoort (bijvoorbeeld duels tegelijk spelen).

## 5. Reislink niet laten raden

- **Token**: 128 bit uit `crypto.getRandomValues` (16 bytes, base64url, 22 tekens) of `crypto.randomUUID()` (122 bit). Gokken is niet haalbaar; een aparte rate limit op het raden is dus niet nodig. Geen volgnummers of korte codes.
- **Fragment in plaats van pad**: `/#r=<token>`. Het fragment gaat niet naar de server, dus de token staat niet in Cloudflare-logs, `Referer` of de linkpreview die WhatsApp of iMessage zelf ophaalt. De app leest de token en stuurt die als header mee naar de API. (Dit is standaard browsergedrag, niet uit de Cloudflare-docs.)
- **Onthouden**: na openen de token in `localStorage` bewaren en het fragment met `history.replaceState` uit de adresbalk halen, zodat een schermafbeelding de link niet lekt.
- **Zoekmachines en referrer**: `X-Robots-Tag: noindex` en `Referrer-Policy: no-referrer`. Een `_headers`-bestand in de assets-map werkt voor assets, maar **niet** voor antwoorden die de Worker zelf maakt ([Headers](https://developers.cloudflare.com/workers/static-assets/headers/)). Zet de headers dus in `_headers` voor de statische bestanden én in de API-responses.
- **Misbruik van `POST /api/reizen`**: iedereen kan reizen aanmaken en de database vullen. Opties, oplopend in zwaarte: (a) accepteren (limieten: 100k schrijfacties per dag, 500 MB); (b) een maximumgrootte per reis en een dagmaximum aan nieuwe reizen in de Worker; (c) de Rate Limiting-binding ([docs](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/): per locatie en bij benadering, `period` 10 of 60 s, Wrangler 4.36 of hoger); (d) Turnstile. Voor (c) kon ik niet bevestigen dat het op het gratis plan beschikbaar is. Advies: (b), of de aanmaakroute alleen openzetten met een geheim dat alleen jij kent.
- **Intrekken**: een gelekte link vervang je door een nieuwe reis aan te maken en de gegevens te kopiëren; voor een gezin volstaat dat.
- **Optioneel**: alleen de SHA-256 van de token opslaan zodat een databaselek geen werkende links geeft. Marginale winst, extra code; weglaten.

## 6. Deployen zonder buildstap

- Wrangler bundelt `worker/index.mjs` zelf; de repo krijgt dus geen buildscript. Eerste keer: `npx wrangler d1 create vakantiezoeker`, het ID in `wrangler.jsonc`, `npx wrangler d1 migrations apply vakantiezoeker --remote`, `npx wrangler deploy`. Wrangler kan een D1 ook automatisch aanmaken bij deploy en het ID terugschrijven ([Wrangler-config](https://developers.cloudflare.com/workers/wrangler/configuration/)).
- **Lokaal**: `npx wrangler dev` draait Worker, assets en een lokale D1-kopie; lokale en productiedata zijn gescheiden ([Lokale ontwikkeling](https://developers.cloudflare.com/d1/best-practices/local-development/)). `node --watch server.mjs` blijft werken voor de statische app, maar kent `/api/*` niet.
- **Automatisch bij push (optioneel, later)**: Workers Builds koppelt de GitHub-repo; het buildcommando is optioneel, het deploycommando is standaard `npx wrangler deploy`, preview voor andere branches `npx wrangler preview` ([Build-configuratie](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)). Gratis plan: 3.000 buildminuten per maand, één build tegelijk, 20 minuten timeout ([Limieten](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)). Workers Builds gebruikt de Wrangler-versie uit `package.json`; er is dan waarschijnlijk een minimale `package.json` met `wrangler` als devDependency nodig, wat schuurt met "geen installatiecommando" in de README. Advies: starten met handmatige `npx wrangler deploy`; Git-koppeling pas als de handmatige stap hindert. Migraties lopen niet vanzelf mee, tenzij je ze aan het deploycommando koppelt.
- **README**: de eerste applicatiewijziging moet de nieuwe stack, vereisten en commando's in de README vastleggen (projectafspraak in AGENTS.md).

## 7. Alternatieven kort

| Optie | Voor | Tegen |
|---|---|---|
| Pages + Pages Functions | bekend, Git-integratie | Cloudflare stuurt nieuwe projecten naar Workers; D1 lokaal alleen met een lokale DB (`preview_database_id`) |
| Durable Object per reis (zonder D1) | echt live, één bron per reis | meer concepten; het ticket vraagt om D1 |
| Alles in de URL (geen backend) | geen hosting | geen live sync; lange links |
| Eén JSON-blob per reis in D1 | schema triviaal | twee telefoons overschrijven elkaar |

## Niet geverifieerd

- Of de Rate Limiting-binding op het gratis Workers-plan beschikbaar is (docs zeggen er niets over).
- Of Workers Builds zonder `package.json` werkt (docs noemen alleen de versie uit `package.json`).
- Hoe lang `localStorage` op iOS Safari blijft staan bij weinig gebruik (browsergedrag, niet in Cloudflare-docs). Bewaar de reislink daarom ook ergens anders, bijvoorbeeld in een chat met jezelf.
- Of `.assetsignore` zichzelf uitsluit; controleer de upload-lijst bij de eerste deploy.
- Hoe indexen meetellen in "rijen geschreven" en "rijen gelezen"; de marge is groot genoeg om dat niet uit te zoeken.

## Open vragen voor vervolgtickets

1. Hoe komt een nieuwe deelnemer in een reis: via dezelfde link, en kiest hij een naam? Wat als drie mensen de link openen?
2. Wat gebeurt er met de bestaande bewaarlijst in `localStorage` bij het eerste openen van een reislink (kaart: "Overstap van bestaande gegevens")?
3. Is 10 seconden vertraging acceptabel, ook voor duels (tegelijk spelen)? Zo niet: Durable Object.
4. Moet er een offline-/foutgedrag komen (swipen zonder bereik in de auto, later syncen)?
5. Wie mag reizen aanmaken (beperking tegen misbruik), en hoe lang blijft een reis bestaan na het boeken?
