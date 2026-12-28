# Vakantiezoeker

Een Nederlandstalige, statische campingvergelijker voor week 34 van 2027, met vertrek vanuit Rijen. De selectie gebruikt Camping La Vallée in Houlgate als referentie voor waterpret met jonge kinderen en zwemmen bij minder weer.

## Stack en vereisten

- HTML, CSS, JavaScript en JSON. De pagina heeft geen framework of buildstap.
- Een moderne browser en Node.js 22.13 of hoger. De lokale server en de tests gebruiken alleen ingebouwde Node.js-modules (de Worker-tests draaien op `node:sqlite`).
- De beslisflow (`reis.html`, `src/trip/`) draait op een [Cloudflare Worker](https://developers.cloudflare.com/workers/) met static assets en een [D1](https://developers.cloudflare.com/d1/)-database. De Worker (`worker/index.js`) draait alleen voor `/api/*`; al het andere zijn statische bestanden. [Wrangler](https://developers.cloudflare.com/workers/wrangler/) staat met een vaste versie in `package.json` en vraagt Node.js 22.19 of hoger.
- [Leaflet](https://leafletjs.com/) 1.9.4 voor de kaart. Leaflet staat in `vendor/leaflet/` (de ESM-build uit het npm-pakket, met `LICENSE.txt`, BSD-2-Clause). De kaarttegels komen van OpenStreetMap, met de vereiste bronvermelding.

## Installeren

Haal de repository op en open de map:

```sh
git clone https://github.com/timoerlemans/vakantiezoeker.git
cd vakantiezoeker
```

Voor de campingvergelijker en de tests is verder niets nodig. Installeer Wrangler voor de beslisflow en het deployen:

```sh
npm ci
```

## Lokaal ontwikkelen

Start de webserver vanuit de projectmap.

```sh
node --watch server.js
```

Open <http://127.0.0.1:8000> in je browser. Node start de server automatisch opnieuw als `server.js` verandert. Ververs de pagina om wijzigingen te zien en stop de server met `Ctrl+C`.

Als er nog een server draait met het oude startcommando, stop die dan eerst met `Ctrl+C`. Wil je een andere poort gebruiken, start dan bijvoorbeeld met `node --watch server.js 8001` en open <http://127.0.0.1:8001>.

## Beslisflow lokaal en online

De flow werkt met een reislink: `/reis#r=<token>`. Het token staat in het fragment en komt dus niet in serverlogs. Alleen de bestanden die in `.assetsignore` met `!` staan, komen online.

Lokaal (Worker, statische bestanden en een lokale D1 op <http://localhost:8787>):

```sh
npm run dev                                          # past migraties lokaal toe en start wrangler dev
npm run reis:nieuw -- "Naam 1,Naam 2,Naam 3" --local # maakt een lokale reis en toont de reislink
```

Online (eenmalig `npx wrangler login`):

```sh
npm run deploy                                    # past migraties toe op D1 en deployt de Worker
npm run reis:nieuw -- "Naam 1,Naam 2,Naam 3"      # maakt de reis en toont het token
npm run reis:nieuwe-link -- [reis-id]             # nieuw token; de oude link werkt niet meer
```

Zet `VAKANTIEZOEKER_URL` op het adres van de Worker om een volledige reislink te krijgen. Op de site zelf kun je geen reis aanmaken. Namen van deelnemers staan alleen in D1, niet in de repository.

## Campinggegevens

De campinglijst staat in `campings.json`. Elke kaart toont onder **Meer informatie** de bronpagina’s voor de voorzieningen en accommodaties. Een apart peuterbad of een waterspeelplek voor jonge kinderen telt mee als peuterwaterpark. Airconditioning staat op **Ja** als er een stacaravan is met zowel drie aparte slaapkamers als airco.

De afstanden zijn autoroutes vanaf een vast punt in Rijen (51.589, 4.919), afgerond op hele kilometers. De routegegevens komen van [OSRM op basis van OpenStreetMap](https://project-osrm.org/).

De afstand, de rijtijd, het weer en de zeewatertemperatuur in augustus komen uit open bronnen en worden met een script berekend:

```sh
node scripts/enrich-open-data.js           # toont wat er zou veranderen
node scripts/enrich-open-data.js --write   # schrijft campings.json bij
node scripts/enrich-open-data.js <id> ...  # alleen deze campings
```

- **Afstand:** een camping zonder afstand krijgt de lengte van de OSRM-route en de bron `route`. Een opgeslagen afstand blijft staan; wijkt de route meer dan 5% af, dan meldt het script dat.
- **Rijtijd:** de OSRM-route vanaf Rijen, zonder pauzes en files, afgerond op 5 minuten.
- **Weer:** het gemiddelde over augustus 2015–2024 uit de ERA5-heranalyse van [Open-Meteo](https://open-meteo.com/), op de locatie van de camping. *Regendagen* zijn dagen met ten minste 1 mm neerslag. ERA5 telt meer lichte regendagen dan weerstations. Gebruik het getal om campings onderling te vergelijken, niet als absolute verwachting.
- **Zeewatertemperatuur:** het gemiddelde over augustus 2023–2025 uit de [marine-API van Open-Meteo](https://open-meteo.com/en/docs/marine-weather-api), op het dichtstbijzijnde zeepunt. Oudere jaren heeft de API niet. Alleen campings met landschap *kust* of hooguit 10 km van zee krijgen deze waarde.

Het script overschrijft geen waarden die uit een andere bron komen. Open-Meteo heeft een limiet per minuut; bij een 429 wacht het script een minuut en probeert het opnieuw.

Reviewscores en geïnspecteerde voorzieningen komen van [ACSI Eurocampings](https://www.eurocampings.nl/). Een camping doet mee als hij een bron `acsi` heeft met de URL van zijn Eurocampings-pagina:

```sh
node scripts/import-acsi.js              # toont wat er zou veranderen
node scripts/import-acsi.js --write      # schrijft campings.json bij
node scripts/import-acsi.js --list <id>  # toont alle ACSI-voorzieningen van één camping
```

Het script leest de schema.org-gegevens van de pagina en vult alleen kenmerken die ACSI eenduidig vastlegt: zwembaden, verwarmd peuterbad, waterspeeltuin, glijbanen, natuurlijk zwemwater, zwemkledingregels, afstand tot de zee, landschap (kust tot 3 km van zee, bos, meer, rivier), het aantal plaatsen (toerplaatsen, vaste plaatsen en huuraccommodaties samen, met de verdeling als toelichting), miniclub en de taal van de animatie, speeltuinen, restaurant en winkel. Een voorziening die ACSI niet noemt, blijft onbekend. Is een waarde al bekend zonder bron en zegt ACSI hetzelfde, dan wordt ACSI de bron. Spreekt ACSI een bestaande waarde tegen, dan blijft die staan en meldt het script een conflict om na te kijken. De score staat in `reviews` met bron `acsi`, op een schaal van 10.

### Opbouw van een camping

`src/facets.js` beschrijft elk kenmerk: het label, de groep, het type (`bool`, `number`, `enum`, `multi` of `text`) en of het filter standaard aanstaat. Een camping in `campings.json` heeft deze velden:

- `id`, `name`, `country`, `region`, `notes` en `bookingUrl`.
- `mood`: één sfeerzin van hoogstens 180 tekens, die op de swipekaart van de beslisflow staat. De zin noemt alleen wat in `facts`, `reviews` of `notes` staat: grootte en ligging, het water, één kenmerk en eventueel één eerlijk minpunt. Onder ongeveer 250 plaatsen heet een camping klein, boven 700 een groot park. Woorden als "rustig" of "gezellig" komen er niet in, want die volgen niet uit de gegevens. Pas de zin aan als de onderliggende gegevens veranderen.
- `location`: `lat` en `lon` van de camping.
- `facts`: per kenmerk een object met `value`, optioneel `source` (een sleutel uit `sources`) en optioneel `note`. Een onbekend gegeven laat je weg; het verschijnt dan als **Onbekend**.
- `reviews`: per reviewbron `score`, `scale`, `count`, `checked` (datum) en `source`. De app rekent de scores om naar een 10-puntsschaal en weegt ze naar het aantal reviews, met een grens van 100 per bron (`MAX_REVIEW_WEIGHT` in `src/facets.js`). Zo overstemt een bron met duizenden reviews de andere niet, en telt een bron met een paar reviews nog steeds licht mee. De kaartjes, de swipekaart en het duelscherm tonen naast dat gemiddelde ook de score per bron, met het aantal reviews erbij, zoals "Google 4,2/5 (1.877)". Er zijn nu vier bronnen: `acsi` (via het importscript), `zoover`, `google` en `campingdirect`. De Zoover-score staat op de pagina van de camping op zoover.nl ("Score uit N reviews"). Een Zoover-pagina telt alleen mee als naam en plaats overeenkomen met de camping. Bij twijfel, zoals twee pagina's voor dezelfde camping met verschillende scores, blijft Zoover weg. De Google-score en het aantal reviews komen uit de Google Places API (New), via Text Search op de campingnaam rond de ligging van de camping (`rating` en `userRatingCount`). De API-sleutel staat lokaal buiten de repo. Een Google-resultaat telt alleen mee als naam en ligging overeenkomen met de camping; een losse plek voor alleen het zwembad of het restaurant telt niet. Een Google-resultaat telt alleen mee als naam en ligging overeenkomen met de camping. De Campingdirect-score (op 10, met aantal) staat bovenaan de campingpagina op campingdirect.com. Diezelfde pagina somt per zwembad, horeca, winkel en kinderclub op wat er op de camping is, met "(Distance : x Km)" voor wat erbuiten ligt en "(High season only)" voor wat alleen in het hoogseizoen open is. Kenmerken met bron `campingdirect` komen daaruit. `false` staat er alleen als de opsomming het onderdeel niet noemt; de `note` zegt dat dan. Kenmerken met bron `anwb-camping` komen van de campingpagina op anwbcamping.nl. Die noemt bijvoorbeeld "Binnenzwembad (op 5 km)" voor een bad buiten de camping, "Animatie voor kinderen" en het aantal slaapkamers per huuraccommodatie.
- `priceQuotes`: zie hieronder.
- `sources`: bronnen per sleutel, elk met `label` en een https-`url`.
- `photos`: per foto `src`, `caption`, `category` (`zwemmen`, `accommodatie`, `park` of `omgeving`) en `source`.

Controleer de catalogus na elke wijziging. Het script meldt fouten in het schema en toont per kenmerk hoeveel campings een bekende waarde en een eigen bron hebben:

```sh
node scripts/check-catalogue.js
node scripts/check-catalogue.js --verbose   # toont ook de gegevens zonder eigen bron
```

`scripts/migrate-v1.js` heeft de catalogus eenmalig omgezet van het oude platte schema. Op een omgezet bestand verandert het script niets.

De prijsvergelijking gebruikt de laagste gepubliceerde huurprijs voor zeven nachten met aankomst op 21 of 23 augustus 2027, voor twee volwassenen en twee kinderen in een stacaravan met drie slaapkamers en airco. `priceQuotes` bevat per aankomstdatum het bedrag in euro's, de accommodatie en de bron. Campings zonder gevonden tarief staan bij sorteren op prijs onderaan. De aanbieder toont de actuele beschikbaarheid en eventuele verplichte toeslagen.

Geschiedenis van de prijzen:

- **6 en 7 december 2026:** eerste ronde, 23 campings met een tarief.
- **13 december 2026:** de 37 campings zonder prijs nagezocht (#31). Alleen Prümtal-Camping Oberweis publiceert al een tarief voor augustus 2027: het bedrag is de nachtprijs vanaf zeven nachten maal zeven. Bij de andere campings staat er nog geen tarief voor augustus 2027 op de site, of laadt de boekingsmodule de prijs pas na een zoekopdracht. Kleinenzhof opent bijvoorbeeld pas op 20 januari 2027 voor het nieuwe seizoen. Voor die campings vult iemand in de finale de prijs met de hand in.
- **13 december 2026, tweede ronde:** de boekingsmodules in de browser doorlopen, alleen met datumkeuze en zoeken; cookies geweigerd. Twaalf campings kregen zo een prijs: via Secureholiday Flower Camping Vitamin, Domaine de Champé, Abijune, L’Escapade, Pommiers des Trois Pays en Seasonova Le Point du Jour; via Roan La Croix du Vieux Pont en De Schatberg; via Homair hu Birkelt village, Südsee-Camp en Landal Wirfttal; en Landal Warsberg via Landal zelf. Bijzonderheden:
  - Landal kent geen zaterdagaankomst. De prijs van Warsberg onder 21 augustus geldt voor aankomst op vrijdag 20 augustus.
  - Homair toont prijzen exclusief boekingskosten en toeristenbelasting.
  - Roan toont naast de prijs een tweede, lager bedrag zonder uitleg. De catalogus neemt het eerste bedrag.
  - Waar er een accommodatie met airco is, staat die in de catalogus; een goedkopere zonder airco staat in de omschrijving.
  - Geen beschikbaarheid in augustus 2027: Domaine de Longemer, ClicoChic L’Écrin de Longemer (vol), Ardennen Camping Bertrix, Papillon Country Resort en Seasonova Les Portes d’Alsace.
  - De reserveringen van Camping des Bords de l’Aure openen pas in januari 2027.
- **13 december 2026, controle van de lage prijzen:** de goedkoopste prijzen uit de eerste ronde opnieuw bekeken, om uit te sluiten dat ze bij een kleinere accommodatie hoorden. Alle Capfun- en Flower-prijzen blijken te gelden voor een accommodatie met 3 slaapkamers; de omschrijving noemt dat nu. Wat er veranderde:
  - De lage prijzen bij Capfun komen doordat de prijzen in de laatste week van augustus flink zakken: een Resort Top Presta kost begin augustus ruim het dubbele.
  - Bij Flower geldt tot eind januari 2027 een vroegboekkorting van 10 tot 20 procent. De omschrijving noemt nu ook de prijs zonder korting.
  - Capfun De Pekelinge, aankomst 23 augustus: de prijs is gestegen van € 696 naar € 731.
  - Capfun IJsselstrand, aankomst 21 augustus: alle accommodaties met 3 slaapkamers zijn inmiddels vol. De prijs blijft staan, met die opmerking erbij.

De campingkaarten tonen foto’s van het park en de huuraccommodaties. De bijschriften noemen het accommodatietype waar dat bekend is. De foto’s staan in een strook die je op mobiel opzij veegt en op een computer met de pijltjes of de knoppen ‹ › doorloopt. De app laadt ze via de openbare links van de aanbieders. Op de detailpagina staat bij elke foto de fotobron.

Een tik op een foto opent de schermvullende fotoviewer (`src/lightbox.js`). Dat werkt in de strook, op de detailpagina en in de beslisflow: op de swipekaart via de knop ⤢ en in de fotolijst eronder. In de viewer veeg je of gebruik je ← →, en Esc of ✕ sluit hem. Foto’s die niet laden, worden overgeslagen. De swipekaart en de viewer slaan zo’n foto daarna de rest van het bezoek over. Sommige sites weigeren foto’s op een andere website (Chrome meldt dan `ERR_BLOCKED_BY_ORB`). Foto’s van zulke sites horen niet in de catalogus.

Een camping heeft tot 15 foto’s. Voor campings met een Capfun-campingpagina vult een script de galerij aan:

```sh
node scripts/import-photos.js                     # toont wat er zou veranderen
node scripts/import-photos.js --write             # schrijft campings.json bij
node scripts/import-photos.js <id>:<bronsleutel>  # leest de galerij van één gekozen bronpagina
```

Het script neemt de foto’s met een alt-tekst uit de map met de meeste galerijfoto’s. De alt-tekst wordt het bijschrift, zonder de naam en de plaats van de camping. Het eerste trefwoord in de tekst bepaalt de categorie; zonder trefwoord wordt het *park* als de tekst de camping noemt en anders *omgeving*. Bestaande foto’s blijven staan. Nieuwe foto’s vullen eerst aan tot 6 voor zwemmen, 4 voor accommodatie, 3 voor het park en 2 voor de omgeving, en daarna in de volgorde van de pagina. Elke nieuwe link wordt eerst opgevraagd.

De galerijen van ACSI hebben geen bijschriften. Foto’s met bron `acsi` zijn met de hand gekozen en beschreven. Ze gebruiken de verkleinde variant (`?impolicy=ec-redesign-detail-image`). Dat geldt ook voor foto’s met bron `campingdirect`: de import gaf daar alleen "image n°1" als bijschrift.

De vijf fictieve voorbeelden (in hetzelfde schema) en hun gegenereerde afbeeldingen staan als testgegevens in `tests/fixtures/campings-demo.json` en `photos/`.

## Zoeken en filteren

Het filterpaneel werkt zoals de Tweakers Pricewatch. Elk kenmerk uit `src/facets.js` waarvoor gegevens bestaan, wordt een filter. Achter elke optie staat hoeveel campings je overhoudt als je die optie kiest. Een filter telt zichzelf daarbij niet mee. Kenmerken zonder gegevens staan onderaan het paneel genoemd. Ze worden filterbaar zodra de catalogus ze bevat.

- **Standaardfilters:** *Peuterbad verwarmd* en *Alle buitenbaden verwarmd* staan aan bij het openen. Je zet ze uit met de chip of het vinkje. **Standaardfilters** zet ze terug. Een onverwarmd buitenpeuterbad telt als niet verwarmd. Natuurlijke zwemvijvers en sproeiplekken zonder bad tellen niet mee.
- **Onbekend:** een camping zonder gegevens voor een kenmerk valt standaard buiten een actief filter. Met **ook onbekend tonen** blijft hij erin.
- **Bereiken:** getallen zoals de afstand en de prijs hebben een van–tot-filter met een histogram. De grenzen tellen mee.
- **Wensen:** de ster naast een ja/nee-kenmerk maakt er een wens van, met gewicht 1 tot 3. Een wens filtert niet. Hij bepaalt de volgorde bij **Beste match**, en de kaart toont welke wensen kloppen.
- **Vrij zoeken:** zoekt in naam, land, regio, notities en tekstkenmerken. Alle woorden moeten voorkomen.
- **Deelbare URL:** de zoekopdracht staat in de adresbalk, bijvoorbeeld `?country=Frankrijk,België&distanceKm=..600&wens=slides:2`. De terugknop gaat terug naar de vorige zoekopdracht.

## Weergaven, bewaren en vergelijken

- **Weergaven:** *Kaartjes* (grote sfeerfoto’s), *Tabel* (de belangrijkste kenmerken naast elkaar) en *Kaart* (de gefilterde campings en Rijen als vertrekpunt). De keuze staat in de URL als `?weergave=tabel` of `?weergave=kaart`.
- **Detailpagina:** de naam van een camping opent `#camping/<id>`, met foto’s per categorie, prijzen per aankomstdag, reviews, alle kenmerken met hun bron, een minikaart en de bronnen. De pagina vervangt de resultaten; er zijn geen pop-upvensters. Deze link is deelbaar. **← Terug naar de resultaten**, Esc of de terugknop van de browser brengt je terug naar de resultaten, op dezelfde plek in de lijst.
- **Bewaren en notities:** ♡ Bewaar zet een camping op je bewaarlijst. Op de detailpagina schrijf je er een notitie bij. Beide staan alleen in deze browser (`localStorage`, sleutel `vakantiezoeker:persoonlijk`). Met **Alleen bewaard** zie je alleen je bewaarlijst.
- **Vergelijken:** vink bij maximaal vier campings *Vergelijk* aan. Onderin verschijnt een balk. **Vergelijk** opent de pagina `#vergelijken`. Die zet de kenmerken per groep naast elkaar, markeert verschillen en maakt de beste waarde vet. Met **Alleen verschillen** verberg je wat gelijk is. De selectie staat in de URL als `?vergelijk=id,id`.

## Mobiel en toegankelijkheid

- **Mobiel (tot 760 px breed):** de filters staan in een uitschuifpaneel achter de knop **Filters (n)**. Daarbij is n het aantal actieve filters. Onderin het paneel staat **Toon N resultaten**, dat bijwerkt terwijl je filtert. Het paneel sluit met die knop, met ×, met Escape of met een klik op de achtergrond.
- **Typen:** bij het zoekveld en de van/tot-velden worden de resultaten 200 ms na de laatste toetsaanslag bijgewerkt. Een vinkje of keuzelijst werkt direct.
- **Toetsenbord en schermlezer:**
  - Een verborgen link **Naar de resultaten** is de eerste tabstop.
  - Elk bedieningselement heeft een zichtbare focusrand.
  - De resultaatteller wordt voorgelezen (`aria-live`).
  - Zolang het filterpaneel open is, is de rest van de pagina `inert`. Tab blijft dan in het paneel, en bij sluiten keert de focus terug naar de knop **Filters**.

## Verificatie

Voer de JavaScript-tests uit en controleer de catalogus:

```sh
node --test tests/*.test.js
node scripts/check-catalogue.js
```

Of allebei in één keer met `npm test`.

Controleer ook de patch op witruimtefouten:

```sh
git diff --check
```
