import assert from "node:assert/strict";
import test from "node:test";

import { applyAcsi, extractAcsi, extractSize, mapAmenities, mapRating, mapSize } from "../scripts/import-acsi.mjs";

// Fictieve pagina: de schema.org-JSON staat ge-escaped in een Next.js-stream,
// zoals op Eurocampings.
const schema = {
  "@type": "Campground",
  name: "Voorbeeldpark",
  aggregateRating: { "@type": "AggregateRating", ratingValue: 8.2, bestRating: 10, reviewCount: 40 },
  amenityFeature: [
    { "@type": "LocationFeatureSpecification", name: "Speeltuin", value: "true" },
    { "@type": "LocationFeatureSpecification", name: "Indoorspeeltuin", value: "false" },
    { "@type": "LocationFeatureSpecification", name: "Waterglijbaan (> 10 m)", value: "true" },
    { "@type": "LocationFeatureSpecification", name: "Waterspeeltuin", value: "true" },
    { "@type": "LocationFeatureSpecification", name: "Gelegen in bos", value: "true" },
    { "@type": "PropertyValue", name: "oppervlakte", value: "300 m²", valueReference: { "@type": "LocationFeatureSpecification", name: "Buitenzwembad", value: "true" } },
    { "@type": "PropertyValue", name: "Verwarmd", value: "ja", valueReference: { "@type": "LocationFeatureSpecification", name: "Peuterbad (voor 1-3 jarigen, < 40 cm)", value: "true" } },
    { "@type": "PropertyValue", name: "talen", value: "Duits, Nederlands", valueReference: { "@type": "LocationFeatureSpecification", name: "Miniclub (min. 4x p.wk in hoogseizoen)", value: "true" } },
    { "@type": "PropertyValue", name: "afstand", value: "800 m", valueReference: { "@type": "LocationFeatureSpecification", name: "Inkoopmogelijkheid", value: "true" } },
    { "@type": "PropertyValue", name: "afstand", value: "2,5 km", valueReference: { "@type": "LocationFeatureSpecification", name: "Afstand tot de zee (max. 10 km)", value: "true" } },
  ],
};
const page = `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify(schema))}])</script>`;

test("extracts rating and amenities from the escaped page data", () => {
  const { rating, amenities } = extractAcsi(page);
  assert.equal(rating.ratingValue, 8.2);
  assert.equal(amenities.get("Indoorspeeltuin").present, false);
  assert.equal(amenities.get("Inkoopmogelijkheid").properties.afstand, "800 m");
});

test("maps amenities to facts and leaves unmentioned facts unknown", () => {
  const facts = mapAmenities(extractAcsi(page).amenities);
  assert.deepEqual(facts, {
    pool: true,
    indoorPool: false,
    outdoorPool: true,
    heatedToddlerPool: true,
    toddlerWaterPark: true,
    slides: true,
    beachDistanceKm: 2.5,
    landscape: ["kust", "bos"],
    kidsClub: true,
    dutchAnimation: true,
    playground: true,
    indoorPlayground: false,
    supermarket: "op loopafstand",
  });
  assert.equal("restaurant" in facts, false);
  assert.equal("swimShortsBan" in facts, false);
});

test("a toddler pool counts as a toddler water park, a missing one does not", () => {
  const amenities = (present, extra = []) =>
    new Map([["Peuterbad (voor 1-3 jarigen, < 40 cm)", { present, properties: {} }], ...extra]);
  assert.equal(mapAmenities(amenities(true)).toddlerWaterPark, true);
  assert.equal("toddlerWaterPark" in mapAmenities(amenities(false)), false, "no toddler pool says nothing about a water playground");
});

test("a rating without reviews is not a review", () => {
  assert.equal(mapRating({ ratingValue: 0, reviewCount: 0 }, "2027-01-01"), null);
  assert.deepEqual(mapRating({ ratingValue: 7.5, bestRating: 10, reviewCount: 3 }, "2027-01-01"), {
    source: "acsi", score: 7.5, scale: 10, count: 3, checked: "2027-01-01",
  });
});

test("ACSI fills unknowns, sources agreeing values and reports conflicts", () => {
  const camping = {
    facts: {
      slides: { value: true },
      restaurant: { value: false },
      playground: { value: true, source: "site" },
      pool: { value: null },
    },
    reviews: [{ source: "zoover", score: 8, scale: 10, count: 10 }],
  };
  const review = { source: "acsi", score: 8.2, scale: 10, count: 40, checked: "2027-01-01" };
  const { changes, conflicts } = applyAcsi(camping, {
    facts: { slides: true, restaurant: true, playground: false, pool: true },
    review,
  });
  assert.deepEqual(camping.facts.slides, { value: true, source: "acsi" }, "agreeing value gets ACSI as source");
  assert.deepEqual(camping.facts.restaurant, { value: false }, "conflicting value without source stays");
  assert.equal(camping.facts.playground.source, "site", "value from another source stays");
  assert.deepEqual(camping.facts.pool, { value: true, source: "acsi" });
  assert.equal(conflicts.length, 2);
  assert.deepEqual(camping.reviews.map(({ source }) => source), ["acsi", "zoover"]);
  assert.equal(changes.length, 3);
  assert.deepEqual(applyAcsi(camping, { facts: { slides: true, pool: true }, review }).changes, [], "a second run changes nothing");
});

test("park size counts touring, seasonal and rental pitches", () => {
  const html = `
    <h4 class="x" role="heading">Gebied</h4><p class="y">12 ha</p>
    <h4 class="x" role="heading">Toerplaatsen</h4><p class="y">150 (80–100 m²)</p>
    <h4 class="x" role="heading">Vaste jaarplaatsen</h4><p class="y">40</p>
    <h4 class="x" role="heading">Huuraccommodaties</h4><p class="y">60</p>`;
  const size = extractSize(html);
  assert.deepEqual(size, { Gebied: "12 ha", Toerplaatsen: "150 (80–100 m²)", "Vaste jaarplaatsen": "40", Huuraccommodaties: "60" });
  assert.deepEqual(mapSize(size), { value: 250, note: "150 toerplaatsen, 40 vaste plaatsen en 60 huuraccommodaties op 12 ha." });
  assert.deepEqual(mapSize({ Toerplaatsen: "80" }), { value: 80, note: "80 toerplaatsen." });
  assert.equal(mapSize({ Gebied: "3 ha" }), null);
});

test("an ACSI note travels with a changed fact", () => {
  const camping = { facts: {} };
  applyAcsi(camping, { facts: { pitchCount: 250 }, notes: { pitchCount: "150 toerplaatsen." } });
  assert.deepEqual(camping.facts.pitchCount, { value: 250, source: "acsi", note: "150 toerplaatsen." });
});

test("an animal meadow counts as a petting zoo", () => {
  const amenities = (present) => new Map([["Dierenweide", { present, properties: {} }]]);
  assert.equal(mapAmenities(amenities(true)).pettingZoo, true);
  assert.equal(mapAmenities(amenities(false)).pettingZoo, false);
  assert.equal("pettingZoo" in mapAmenities(new Map()), false, "not mentioned stays unknown");
});
