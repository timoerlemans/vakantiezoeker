# Vakantiezoeker

Een Nederlandstalige, statische campingvergelijker voor week 34 van 2027, met vertrek vanuit Rijen. De selectie gebruikt Camping La Vallée in Houlgate als referentie voor waterpret met jonge kinderen en zwemmen bij minder weer.

## Stack en vereisten

- HTML, CSS, JavaScript en JSON. De pagina heeft geen framework of buildstap.
- Een moderne browser en Node.js 20 of hoger. De lokale server en de tests gebruiken alleen ingebouwde Node.js-modules.

## Installeren

Er is geen installatiecommando nodig. Haal de repository op en open de map:

```sh
git clone https://github.com/timoerlemans/vakantiezoeker.git
cd vakantiezoeker
```

## Lokaal ontwikkelen

Start de webserver vanuit de projectmap.

```sh
node --watch server.mjs
```

Open <http://127.0.0.1:8000> in je browser. Node start de server automatisch opnieuw als `server.mjs` verandert. Ververs de pagina om wijzigingen te zien en stop de server met `Ctrl+C`.

Als er nog een server draait met het oude startcommando, stop die dan eerst met `Ctrl+C`. Wil je een andere poort gebruiken, start dan bijvoorbeeld met `node --watch server.mjs 8001` en open <http://127.0.0.1:8001>.

## Campinggegevens

De campinglijst staat in `campings.json`. Elke kaart toont onder **Meer informatie** de bronpagina’s voor de voorzieningen en accommodaties. Een apart peuterbad of een waterspeelplek voor jonge kinderen telt mee als peuterwaterpark. Airconditioning staat op **Ja** als er een stacaravan is met zowel drie aparte slaapkamers als airco.

De resultaten bevatten alleen campings waarvan is bevestigd dat ze een verwarmd peuterbad hebben en alle buitenbaden verwarmen. Een onverwarmd buitenpeuterbad valt ook onder deze eis. Natuurlijke zwemvijvers en sproeiplekken zonder bad vallen buiten deze controle. De kaarten vermelden de bron en, waar beschikbaar, het gepubliceerde verwarmingsseizoen.

De afstanden zijn autoroutes vanaf een vast punt in Rijen (51.589, 4.919), afgerond op hele kilometers. De routegegevens komen van [OSRM op basis van OpenStreetMap](https://project-osrm.org/). Onbevestigde gegevens hebben de waarde `null` en verschijnen als **Onbekend**.

De prijsvergelijking gebruikt de laagste gepubliceerde huurprijs die op 6 december 2026 gevonden is voor zeven nachten met aankomst op 21 of 23 augustus 2027, voor twee volwassenen en twee kinderen in een stacaravan met drie slaapkamers en airco. `priceQuotes` bevat per aankomstdatum het bedrag in euro's, de accommodatie en de bron. Campings zonder gevonden tarief staan bij sorteren op prijs onderaan. De aanbieder toont de actuele beschikbaarheid en eventuele verplichte toeslagen.

De campingkaarten tonen foto’s van het park en de huuraccommodaties. De bijschriften noemen het accommodatietype waar dat bekend is. De app laadt de foto’s via de openbare links van de aanbieders. Bij elke uitvergrote foto staat de fotobron.

De vijf fictieve voorbeelden en hun gegenereerde afbeeldingen staan als testgegevens in `tests/fixtures/campings-demo.json` en `photos/`.

## Verificatie

Voer de JavaScript-tests uit:

```sh
node --test tests/app.test.mjs
```

Controleer ook de patch op witruimtefouten:

```sh
git diff --check
```
