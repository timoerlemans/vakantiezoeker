import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  FILTER_FACETS,
  createState,
  defaultState,
  facetCounts,
  filterCampings,
  matchesText,
  relaxations,
  sortCampings,
  wishScore,
} from "../src/search.mjs";
import { decodeState, encodeState } from "../src/url-state.mjs";

// Bouwt een fictieve camping in schema v2 uit losse kenmerken.
function camping({ id, country = null, name = id, region, notes, priceQuotes, reviews, ...facts }) {
  return {
    id,
    name,
    country,
    region,
    notes,
    priceQuotes,
    reviews,
    facts: Object.fromEntries(Object.entries(facts).map(([key, value]) => [key, { value }])),
  };
}
const v2 = (list) => list.map(camping);
const ids = (list) => list.map(({ id }) => id);
const search = (filters, extra = {}) => ({ ...createState(), ...extra, filters });

test("combined filters require known matching facts", () => {
  const all = { pool: true, slides: true, mobileHome3Bedrooms: true, airConditioning: true };
  const campings = v2([
    { id: "match", country: "Frankrijk", distanceKm: 590, ...all },
    { id: "too-far", country: "Frankrijk", distanceKm: 601, ...all },
    { id: "unknown-distance", country: "Frankrijk", distanceKm: null, ...all },
    { id: "unknown-facility", country: "Frankrijk", distanceKm: 500, ...all, pool: null },
    { id: "no-slides", country: "Frankrijk", distanceKm: 500, ...all, slides: false },
    { id: "wrong-country", country: "België", distanceKm: 500, ...all },
    { id: "unknown-accommodation", country: "Frankrijk", distanceKm: 500, ...all, airConditioning: null },
  ]);

  const result = filterCampings(campings, search({
    country: { values: ["Frankrijk"] },
    distanceKm: { max: 600 },
    pool: { value: true },
    slides: { value: true },
    mobileHome3Bedrooms: { value: true },
    airConditioning: { value: true },
  }));
  assert.deepEqual(ids(result), ["match"]);
});

test("range filters include both boundaries and exclude unknown values unless asked", () => {
  const campings = v2([
    { id: "unknown", distanceKm: null },
    { id: "missing" },
    { id: "at-start", distanceKm: 0 },
    { id: "too-near", distanceKm: 99 },
    { id: "at-minimum", distanceKm: 100 },
    { id: "at-maximum", distanceKm: 600 },
    { id: "too-far", distanceKm: 601 },
  ]);

  assert.deepEqual(ids(filterCampings(campings, search({ distanceKm: { min: 100, max: 600 } }))), ["at-minimum", "at-maximum"]);
  assert.deepEqual(ids(filterCampings(campings, search({ distanceKm: { min: 0 } }))), [
    "at-start", "too-near", "at-minimum", "at-maximum", "too-far",
  ]);
  assert.deepEqual(filterCampings(campings, search({ distanceKm: { min: 601, max: 600 } })), []);
  assert.deepEqual(ids(filterCampings(campings, search({ distanceKm: { max: 99, unknown: true } }))), [
    "unknown", "missing", "at-start", "too-near",
  ]);
  // "Ook onbekend" zonder grens is geen filter.
  assert.deepEqual(filterCampings(campings, search({ distanceKm: { unknown: true } })), campings);
  assert.deepEqual(filterCampings(campings, createState()), campings);
});

test("several countries combine as one choice; Onbekend is its own option", () => {
  const campings = v2([
    { id: "nl", country: "Nederland", distanceKm: 200, pool: true },
    { id: "be", country: "België", distanceKm: 450, pool: true },
    { id: "fr", country: "Frankrijk", distanceKm: 600, pool: true },
    { id: "fr-no-pool", country: "Frankrijk", distanceKm: 605, pool: false },
    { id: "fr-near", country: "Frankrijk", distanceKm: 199, pool: true },
    { id: "unknown-country", distanceKm: 450, pool: true },
  ]);

  const filters = { country: { values: ["Frankrijk", "België"] }, distanceKm: { min: 200 }, pool: { value: true } };
  assert.deepEqual(ids(filterCampings(campings, search(filters))), ["be", "fr"]);
  filters.country.unknown = true;
  assert.deepEqual(ids(filterCampings(campings, search(filters))), ["be", "fr", "unknown-country"]);
  assert.deepEqual(ids(filterCampings(campings, search({ country: { values: [], unknown: true } }))), ["unknown-country"]);
});

test("the heated pools are default filters that can be switched off or widened", () => {
  const campings = v2([
    { id: "both", heatedToddlerPool: true, heatedOutdoorPools: true },
    { id: "toddler-only", heatedToddlerPool: true, heatedOutdoorPools: false },
    { id: "unknown", heatedToddlerPool: true, heatedOutdoorPools: null },
  ]);
  const state = defaultState();
  assert.deepEqual(ids(filterCampings(campings, state)), ["both"]);

  state.filters.heatedOutdoorPools.unknown = true;
  assert.deepEqual(ids(filterCampings(campings, state)), ["both", "unknown"]);

  delete state.filters.heatedOutdoorPools;
  assert.deepEqual(ids(filterCampings(campings, state)), ["both", "toddler-only", "unknown"]);
});

test("free text ignores case and accents and needs every word", () => {
  const houlgate = camping({ id: "a", name: "La Vallée", region: "Normandië", notes: "Overdekt zwembad bij het strand" });
  assert.ok(matchesText(houlgate, "vallee"));
  assert.ok(matchesText(houlgate, "NORMANDIE strand"));
  assert.ok(!matchesText(houlgate, "normandie bos"));
  assert.ok(matchesText(houlgate, "  "));

  const operated = camping({ id: "b", operator: "Sandaya", landscape: ["kust", "bos"] });
  assert.ok(matchesText(operated, "sandaya"));
  assert.ok(matchesText(operated, "bos"));
});

test("counts per option ignore the facet's own filter and match the filtered result", () => {
  const campings = v2([
    { id: "a", country: "Frankrijk", lazyRiver: true, slideCount: 4, landscape: ["kust"] },
    { id: "b", country: "Frankrijk", lazyRiver: false, slideCount: 1, landscape: ["bos", "meer"] },
    { id: "c", country: "België", lazyRiver: true, landscape: ["kust", "bos"] },
    { id: "d", country: "België", lazyRiver: null, slideCount: 7 },
  ]);
  const state = search({ country: { values: ["Frankrijk"] }, lazyRiver: { value: true } });
  const counts = facetCounts(campings, state);

  // Land telt zonder het landfilter, maar met het lazy-riverfilter.
  assert.deepEqual(counts.country.options, [{ value: "België", count: 1 }, { value: "Frankrijk", count: 1 }]);
  // Lazy river telt binnen Frankrijk, zonder het eigen filter.
  assert.deepEqual([counts.lazyRiver.yes, counts.lazyRiver.no, counts.lazyRiver.unknown], [1, 1, 0]);
  assert.deepEqual(counts.landscape.options.filter(({ count }) => count), [{ value: "kust", count: 1 }]);
  assert.deepEqual(counts.slideCount.domain, [1, 7]);
  assert.deepEqual(counts.slideCount.values, [4]);
  assert.equal(counts.wavePool.known, 0);
});

test("every Ja count equals the number of results after ticking that option", async () => {
  const catalogue = JSON.parse(await readFile(new URL("../campings.json", import.meta.url), "utf8"));
  for (const state of [defaultState(), createState(), search({ country: { values: ["Frankrijk"] } })]) {
    const counts = facetCounts(catalogue, state);
    for (const facet of FILTER_FACETS.filter(({ type }) => type === "bool")) {
      const ticked = { ...state, filters: { ...state.filters, [facet.key]: { value: true } } };
      assert.equal(counts[facet.key].yes, filterCampings(catalogue, ticked).length, facet.key);
    }
    for (const { value, count } of counts.country.options) {
      const only = { ...state, filters: { ...state.filters, country: { values: [value] } } };
      assert.equal(count, filterCampings(catalogue, only).length, value);
    }
  }
});

test("the wish score weighs wishes and counts unknown as not met", () => {
  const full = camping({ id: "full", lazyRiver: true, wavePool: true });
  const half = camping({ id: "half", lazyRiver: true, wavePool: null });
  assert.equal(wishScore(full, {}), null);
  assert.deepEqual(wishScore(half, { lazyRiver: 1, wavePool: 3 }), {
    score: 0.25, matched: ["lazyRiver"], missing: [], unknown: ["wavePool"],
  });
  assert.equal(wishScore(full, { lazyRiver: 1, wavePool: 3 }).score, 1);
});

test("best match ranks by wish score, then review score, then distance", () => {
  const reviews = (score) => [{ score, scale: 10, count: 10 }];
  const campings = v2([
    { id: "no-wish-near", lazyRiver: false, distanceKm: 100 },
    { id: "wish-low-review", lazyRiver: true, distanceKm: 300, reviews: reviews(7) },
    { id: "wish-far", lazyRiver: true, distanceKm: 500, reviews: reviews(9) },
    { id: "wish-near", lazyRiver: true, distanceKm: 200, reviews: reviews(9) },
  ]);
  const state = { ...createState(), wishes: { lazyRiver: 2 } };
  assert.deepEqual(ids(sortCampings(campings, state)), ["wish-near", "wish-far", "wish-low-review", "no-wish-near"]);
  // Zonder wensen is de beste match de kortste afstand.
  assert.deepEqual(ids(sortCampings(campings, createState())), ["no-wish-near", "wish-near", "wish-low-review", "wish-far"]);
});

test("distance sorting leaves unknown distances last", () => {
  const campings = v2([
    { id: "unknown", distanceKm: null },
    { id: "far", distanceKm: 700 },
    { id: "near", distanceKm: 145 },
  ]);
  assert.deepEqual(ids(sortCampings(campings, { ...createState(), sort: "distance" })), ["near", "far", "unknown"]);
});

test("price sorting uses the selected arrival date and leaves unknown prices last", () => {
  const saturday = "2027-08-21";
  const monday = "2027-08-23";
  const campings = v2([
    { id: "unknown" },
    { id: "saturday-only", priceQuotes: { [saturday]: { amountEUR: 450 } } },
    { id: "both", priceQuotes: { [saturday]: { amountEUR: 525 }, [monday]: { amountEUR: 490 } } },
    { id: "monday-only", priceQuotes: { [monday]: { amountEUR: 520 } } },
  ]);
  const sorted = (sort, arrival) => ids(sortCampings(campings, { ...createState(), sort, arrival }));

  assert.deepEqual(sorted("price-asc", saturday), ["saturday-only", "both", "unknown", "monday-only"]);
  assert.deepEqual(sorted("price-desc", monday), ["monday-only", "both", "unknown", "saturday-only"]);
  assert.deepEqual(
    ids(filterCampings(campings, search({ price: { max: 500 } }, { arrival: monday }))),
    ["both"],
  );
});

test("review and slide sorting put the highest first", () => {
  const campings = v2([
    { id: "few", slideCount: 1, reviews: [{ score: 9, scale: 10, count: 5 }] },
    { id: "many", slideCount: 8, reviews: [{ score: 4, scale: 5, count: 900 }] },
    { id: "none" },
  ]);
  assert.deepEqual(ids(sortCampings(campings, { ...createState(), sort: "review" })), ["few", "many", "none"]);
  assert.deepEqual(ids(sortCampings(campings, { ...createState(), sort: "slides" })), ["many", "few", "none"]);
});

test("an empty result suggests which filter to drop", () => {
  const campings = v2([
    { id: "a", pool: true, lazyRiver: false, distanceKm: 800 },
    { id: "b", pool: true, lazyRiver: false, distanceKm: 300 },
  ]);
  const state = search({ lazyRiver: { value: true }, distanceKm: { max: 500 } });
  assert.deepEqual(filterCampings(campings, state), []);
  assert.deepEqual(relaxations(campings, state), [{ key: "lazyRiver", count: 1 }]);
  assert.deepEqual(relaxations(campings, search({ lazyRiver: { value: true }, pool: { value: false } })), []);
});

test("the URL holds only what differs from the defaults and round-trips", () => {
  assert.equal(encodeState(defaultState()), "");
  assert.deepEqual(decodeState(""), defaultState());

  const state = defaultState();
  state.q = "bretagne strand";
  delete state.filters.heatedOutdoorPools;
  state.filters.heatedToddlerPool.unknown = true;
  state.filters.swimShortsBan = { value: false };
  state.filters.distanceKm = { min: 100, max: 600, unknown: true };
  state.filters.price = { max: 900 };
  state.filters.country = { values: ["Frankrijk", "België"] };
  state.filters.landscape = { values: [], unknown: true };
  state.wishes = { lazyRiver: 2, slides: 1 };
  state.sort = "price-asc";
  state.arrival = "2027-08-23";

  const query = encodeState(state);
  assert.equal(
    decodeURIComponent(query.replaceAll("+", " ")),
    "q=bretagne strand&heatedOutdoorPools=alle&swimShortsBan=nee&distanceKm=100..600&price=..900&country=Frankrijk,België"
      + "&onbekend=heatedToddlerPool,distanceKm,landscape&wens=lazyRiver:2,slides&sort=price-asc&aankomst=2027-08-23",
  );
  assert.deepEqual(decodeState(query), state);
});

test("unknown or malformed URL parameters are ignored", () => {
  const state = decodeState("?bestaatniet=ja&pool=misschien&distanceKm=abc&slideCount=3..&landscape=kust,woestijn"
    + "&wens=pool:9,lazyRiver:2,distanceKm&sort=gok&aankomst=2030-01-01&onbekend=nergens");
  const expected = defaultState();
  expected.filters.slideCount = { min: 3 };
  expected.filters.landscape = { values: ["kust"] };
  expected.wishes = { lazyRiver: 2 };
  assert.deepEqual(state, expected);
});

test("view, comparison and saved-only round-trip through the URL", () => {
  const state = { ...defaultState(), view: "kaart", compare: ["camping-a", "camping-b"], savedOnly: true };
  const query = encodeState(state);
  assert.match(query, /weergave=kaart/);
  assert.match(query, /vergelijk=camping-a%2Ccamping-b/);
  assert.match(query, /bewaard=ja/);
  assert.deepEqual(decodeState(query), state);

  const messy = decodeState("?weergave=plattegrond&vergelijk=a,a,b,%3Cx%3E,c,d,e&bewaard=misschien");
  assert.equal(messy.view, "kaartjes");
  assert.deepEqual(messy.compare, ["a", "b", "c", "d"]);
  assert.equal(messy.savedOnly, false);
  assert.equal(encodeState(defaultState()), "");
});
