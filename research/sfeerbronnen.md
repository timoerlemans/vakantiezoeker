# Sfeerbronnen per camping

Onderzoek voor issue #23 (kaart #21). Datum: 2026-12-07. Planning, geen bouw: `campings.json` en de app zijn niet gewijzigd.

## Kort antwoord

- **Bruikbaar zonder juridisch gedoe:** eigen data (kenmerken, landschap, aantal plekken, scores) voor de sfeerzin, en links naar de reviewpagina's (die staan al in `sources`).
- **Reviewcitaten opslaan en tonen mag niet zonder toestemming** (Zoover: kopiëren verboden zonder schriftelijke toestemming). Voor ACSI/Eurocampings kon ik de voorwaarden niet vinden; behandel het als verboden.
- **Video's** zijn per camping niet betrouwbaar te koppelen zonder handwerk. Embedden via de YouTube-speler mag wel, scrapen van YouTube niet.
- **Luchtfoto's en omgeving** kunnen we afleiden uit de coördinaten (al aanwezig) met open data; dat is de enige bron die voor alle 63 schaalbaar is.
- **Sfeerzin:** uit bestaande velden, sjabloon plus handmatige controle. Zie de voorbeelden hieronder.

## Wat we nu al hebben

Uit `campings.json` (63 campings, tellingen met `jq`):

| Gegeven | Dekking |
| --- | --- |
| `sources.acsi` (Eurocampings-URL) | 61 van 63 |
| `sources.zoover` | 44 van 63 |
| `facts.landscape` (bos 19, kust 14, meer 25, rivier 15) | 54 van 63 |
| `facts.pitchCount` | 61 van 63 |
| `notes` (vrije tekst) | bij een deel, vaak leeg |
| Foto's per categorie: zwemmen 282, park 328, accommodatie 153, omgeving 118 | alle |
| YouTube-/videolink in `sources` | 0 |

Bestaande scripts: `scripts/import-acsi.mjs` haalt de Eurocampings-pagina op (gewone `fetch` met browser-User-Agent) en leest de schema.org-JSON (`aggregateRating`, `amenityFeature`) uit de Next.js-stream. `scripts/import-photos.mjs` haalt galerijfoto's van de campingpagina. `scripts/enrich-open-data.mjs` gebruikt open data (Open-Meteo, OSRM). Ze draaien droog tenzij `--write`.

## Per bron

### 1. Reviewcitaten ACSI Eurocampings

- **Wat staat er:** totaalscore, negen categoriescores (sanitair, kindvriendelijkheid, zwembad, omgeving, ...) en enkele reviews met initialen, groepstype en verblijfsmaand. Steekproef Capfun Wondermolen ([pagina](https://www.eurocampings.nl/nederland/noord-brabant/molenschot/capfun-camping-wondermolen-121786/)): 2 van de 4 reviews zichtbaar, van elk alleen de eerste zin. Voorbeeld (februari 2026, gezin met kinderen 4-12): "Ga hier niet heen voor de rust, maar verwacht kinderen die hieperdepieper zijn, herrie en toffe glijbanen."
- **Koppelen:** betrouwbaar; de URL staat al bij 61 van 63. Maar het aantal reviews is soms minuscuul (Wondermolen: 4, De Fruithof: 5), dus een citaat is dan anekdotisch.
- **Mag het:** voorwaarden niet gevonden. `eurocampings.nl/algemene-voorwaarden/` en `/extra-information/voorwaarden/` geven 404 en een zoekopdracht leverde geen reviewvoorwaarden op. [robots.txt](https://www.eurocampings.nl/robots.txt) verbiedt `/campsite/review/` en `/campsite/search/` voor alle bots. Conclusie: citaten niet opslaan; score en link tonen (gebeurt al).
- **Werk:** laag voor scores (al gedaan), hoog en juridisch onzeker voor citaten.

### 2. Reviewcitaten Zoover

- **Wat staat er:** totaalscore, vijf categoriescores (kindvriendelijk, ligging, prijs/kwaliteit, hygiëne, sanitair), een blok "Deze camping in het kort" met vier punten, en reviews met titel, naam, datum en reisgezelschap. Steekproef Wondermolen ([pagina](https://www.zoover.nl/a/200107/capfun-wondermolen)): 359 reviews, score 8,8. Voorbeeld: "Fantastische camping" (Marco, 04-10-2026, met jonge kinderen): "Heerlijk 10 dagen op deze camping genoten. Vooral voor kinderen is er echt veel te doen."
- **Koppelen:** betrouwbaar; URL aanwezig bij 44 van 63. Voor de overige 19 is niet nagegaan of er een Zoover-pagina bestaat.
- **Mag het:** nee, niet zonder toestemming. [Gebruiksvoorwaarden](https://www.zoover.nl/gebruiksvoorwaarden): informatie gebruiken om vakanties te vinden mag, "maar niet kopiëren, aanpassen, verspreiden of verkopen zonder voorafgaande schriftelijke toestemming van Zoover"; alles op de site is "beschermd door intellectuele rechten". Ook de [algemene voorwaarden](https://www.zoover.nl/algemene-voorwaarden): "Alle teksten, foto's en logo's op deze site zijn beschermd door intellectuele rechten". [robots.txt](https://www.zoover.nl/robots.txt): `/review*` en `/api` zijn voor alle bots disallowed (alleen `/api/getReviews` mag), `ai-train=no`. Over scrapen als zodanig zeggen de voorwaarden niets.
- **Werk:** de voorwaarden zijn de blokkade, niet de techniek. Optie: Zoover om toestemming vragen voor korte citaten met bronvermelding en link; uitkomst onzeker.

### 3. Video's (YouTube, eigen site)

- **Gevonden:** geen enkele camping heeft een videolink in `sources`. Een zoekopdracht naar een rondleiding van Wondermolen vond geen video; de Eurocampings-pagina toont ook geen video.
- **Koppelen:** niet betrouwbaar automatisch. Zoeken op campingnaam geeft vlogs van derden, campings met dezelfde naam of verouderd beeld. Handmatig kiezen en controleren per camping.
- **Mag het:** [YouTube-voorwaarden](https://www.youtube.com/t/terms): "Ook mag u YouTube-video's weergeven via de insluitbare YouTube-speler." Toegang met "robots, botnets of scrapers" is verboden. Dus handmatig vinden en embedden of linken mag; massaal ophalen niet. Video's op de eigen site van een camping: linken kan, kopiëren niet.
- **Werk:** schatting ongeveer 5 minuten per camping, dus ruim 5 uur voor 63, met een groot deel dat niets oplevert. Niet voor de eerste versie. Later eventueel een optioneel veld `video`.

### 4. Luchtfoto's en omgeving

- **Luchtfoto:** coördinaten zijn er voor alle 63 (`location`). Satellietbeeld van Google is niet buiten hun eigen kaartspeler te hergebruiken. Open alternatieven: PDOK-luchtfoto's (Nederland) en OpenStreetMap-kaartfragmenten (ODbL, bronvermelding verplicht). Voor Frankrijk, Duitsland, Luxemburg en België zijn eigen diensten nodig. Die voorwaarden heb ik niet onderzocht (open vraag).
- **Omgeving in woorden:** `landscape` (54 van 63) en `beachDistanceKm` (19) zijn er al. Aanvullen met OpenStreetMap (Overpass): afstand tot water, bos, dorp. Past bij `enrich-open-data.mjs`. OSM is open met bronvermelding. Schatting: een dag werk; precisie matig (wat is "aan het water"?).
- **Eigen foto's:** de categorie "omgeving" heeft al 118 foto's; dat is nu het dichtste bij een luchtbeeld.

### 5. Niet bereikbaar

camping.info en Kompas blokkeren geautomatiseerde verzoeken. Niet omzeild; genoteerd en overgeslagen. ANWB Camping staat als bron bij 14 campings maar is niet apart onderzocht.

## Overzicht

| Bron | Dekking van 63 | Koppelen | Mag het | Werk |
| --- | --- | --- | --- | --- |
| Zoover-citaat | 44 | goed | nee zonder toestemming | blokkade |
| ACSI-citaat | 61 | goed | voorwaarden onbekend, robots verbiedt reviewpagina | onzeker |
| Scores + link naar review | 61 / 44 | goed | ja (feit + link, staat al in app) | klaar |
| YouTube-video | 0 nu | slecht | embedden ja, scrapen nee | ruim 5 uur handwerk |
| Luchtfoto | 63 (coördinaten) | goed | alleen open bronnen | middel, uit te zoeken |
| Omgeving via OSM | 63 | goed | ja met bronvermelding | circa een dag |
| Eigen data naar sfeerzin | 63 | n.v.t. | ja | zie hieronder |

## De sfeerzin: een eerlijke aanpak

Regel: elke bewering in de zin komt uit een veld in `campings.json` (met `source`) of uit een score. Niets bijverzinnen over "gezellig" of "rustig" als geen veld dat dekt. Bouwsteen: **type terrein** (landscape + pitchCount) + **water** (indoorPool, outdoorPool, slides, naturalSwimming) + **één kenmerkende eigenschap** (animatie/kidsClub, beachDistanceKm, pettingZoo) + eventueel **één eerlijke kanttekening** (score, swimShortsBan, ontbrekend).

Voor "rustig" bestaat geen veld. Een grove maat is `pitchCount` (klein onder circa 250, groot boven circa 700), maar zeg dan "kleine camping" of "groot park", niet "rustig".

### Voorbeeldzinnen (proef, echte data)

1. **Capfun De Wondermolen** (bos, 708 huuraccommodaties, binnen- en buitenbaden, glijbanen, animatie; ACSI 8,4 op 4 reviews, Zoover 8,8 op 359): *"Druk bosresort voor gezinnen, met binnenbad, glijbanen en veel animatie; niet de plek voor rust."* De laatste clausule steunt op de ACSI-review van feb. 2026; zonder die review (alleen velden) vervalt ze.
2. **RCN de Schotsman** (kust en meer, 3 km tot strand, 953 plekken, binnen- en buitenbad, glijbanen, animatie; ACSI 7,8 / Zoover 7,3): *"Groot kustpark, 3 km van het strand, met binnen- en buitenbad en glijbanen; scores rond 7,5, dus solide maar geen uitblinker."*
3. **Camping Auf Kengert** (bos, Luxemburg, 203 plekken, buitenbad, geen binnenbad; ACSI 8,4 / Zoover 8,2): *"Middelgrote boscamping in Luxemburg met buitenbad en binnenspeeltuin; geen binnenzwembad voor een regenachtige dag."*
4. **Südsee-Camp** (bos en meer, 1508 plekken, zwemmeer, glijbanen, geen Nederlandse animatie; ACSI 8,7 op 404 reviews): *"Zeer groot bosterrein met zwemmeer en overdekt zwemparadijs (apart betalen); geen Nederlandse animatie."* Let op: `facts.indoorPool` staat hier op `false` terwijl `notes` een overdekt zwemparadijs noemt; eerst rechtzetten.
5. **Camping L'Escapade** (Normandië, meer en rivier, 137 plekken, overdekt bad, glijbanen, kidsclub, zwembroekplicht, geen NL-animatie; ACSI 8,2 op 435 / Zoover 8,8 op 17): *"Kleine camping aan het water in Normandië, met overdekt bad, glijbanen en kidsclub; zwembroek verplicht, geen Nederlandse animatie."*

Wat de voorbeelden laten zien:

- Het werkt bij campings met rijke data. Bij campings zonder `notes`, `landscape` of reviews (9 zonder landschap, 19 zonder Zoover) wordt de zin dun; daar is "onbekend" eerlijker dan raden.
- Een kanttekening maakt de zin geloofwaardig, maar komt vaak uit een review (voorbeeld 1). Cijfers (hoge kindvriendelijkheid, lage sanitairscore) zijn feiten en kunnen zonder citaat in de zin.
- `pitchCount` telt bij Capfun huuraccommodaties, elders plekken; niet vergelijkbaar zonder de `note`.

### Wie schrijft de zin

Voorstel: eenmalig 63 zinnen laten schrijven op basis van de velden (door Claude, buiten de app), door Tim laten nalopen (circa 1,5 uur) en opslaan in een nieuw veld (bijv. `vibe`) in `campings.json`. Dat past bij "geen LLM in de app" op de kaart. Alternatief: een sjabloon in `scripts/` die een conceptzin genereert; reproduceerbaar maar saaier.

## Aanbeveling

1. **Eerste versie:** sfeerzin uit eigen data (concept plus handmatige controle), plus bestaande scores en links naar Zoover/ACSI. Geen citaten.
2. **Daarna, als er tijd is:** OSM-afgeleide omgevingskenmerken om `landscape`-gaten en ligging te dichten.
3. **Alleen als gewenst:** Zoover om toestemming vragen voor korte citaten; handmatig een YouTube-embed zoeken voor de finalisten (niet voor alle 63).

## Open vragen

- Voorwaarden Eurocampings/ACSI over hergebruik van reviews: niet gevonden (404 op de verwachte pagina's). Navragen bij ACSI of via de site-footer zoeken.
- Toestemming van Zoover voor citaten: wil Tim dat navragen?
- Datakwaliteit: Südsee-Camp heeft `indoorPool: false` maar `notes` noemt een overdekt zwemparadijs. Tegenstrijdigheden tussen `notes` en `facts` nalopen voordat de zin ze overneemt.
- "Rustig" heeft geen veld: ontwerpbeslissing voor de kaart (sfeerlabel, en waar komt het vandaan?).
- Drempel voor het tonen van een score bij heel weinig reviews (4-5 bij ACSI).
- Luchtfoto's: welke open diensten per land en hun voorwaarden; niet onderzocht.
