// De zoekmachine zonder DOM: filteren, teltallen per filteroptie, vrij zoeken,
// wensscore en sorteren. Alles werkt op een zoekstatus (zie createState) en
// leest kenmerken uit src/facets.mjs.

import { FACETS, FACETS_BY_KEY, GROUPS, factValue } from "./facets.mjs";

export const ARRIVAL_DATES = [
  { value: "2027-08-21", label: "Za 21–28 aug" },
  { value: "2027-08-23", label: "Ma 23–30 aug" },
];

// De prijs hangt af van de gekozen aankomstdag en staat daarom niet in facets.mjs.
export const PRICE_FACET = {
  key: "price",
  label: "Huurprijs voor 7 nachten",
  group: "prijs",
  type: "number",
  priority: "primary",
  unit: "€",
  min: 0,
  step: 50,
};

export const FILTER_GROUPS = [
  ...GROUPS.slice(0, 2),
  { key: "prijs", label: "Prijs" },
  ...GROUPS.slice(2),
];

export const SORTS = [
  { key: "match", label: "Beste match" },
  { key: "distance", label: "Kortste afstand" },
  { key: "price-asc", label: "Laagste prijs" },
  { key: "price-desc", label: "Hoogste prijs" },
  { key: "review", label: "Hoogste reviewscore" },
  { key: "slides", label: "Meeste glijbanen" },
];

export const MAX_WISH_WEIGHT = 3;

export const FILTER_FACETS = [PRICE_FACET, ...FACETS.filter((facet) => facet.type !== "text")];
const FILTER_FACETS_BY_KEY = new Map(FILTER_FACETS.map((facet) => [facet.key, facet]));

export function filterFacet(key) {
  return FILTER_FACETS_BY_KEY.get(key);
}

export function valueOf(camping, key, arrival) {
  if (key === "price") return camping.priceQuotes?.[arrival]?.amountEUR ?? null;
  return factValue(camping, key);
}

// Zoekstatus:
//   q        vrije zoektekst
//   filters  per kenmerk: bool   { value: true | false, unknown? }
//                         number { min?, max?, unknown? }
//                         enum / multi { values: [...], unknown? }
//            `unknown: true` laat campings zonder bekende waarde ook door.
//   wishes   per ja/nee-kenmerk een gewicht van 1 tot MAX_WISH_WEIGHT
//   sort     sleutel uit SORTS
//   arrival  aankomstdatum voor de prijs
//   view     weergave uit VIEWS
//   compare  ids van maximaal vier campings om te vergelijken
//   savedOnly  alleen campings op de eigen bewaarlijst
export const VIEWS = [
  { key: "kaartjes", label: "Kaartjes" },
  { key: "tabel", label: "Tabel" },
  { key: "kaart", label: "Kaart" },
];

export function createState() {
  return {
    q: "",
    filters: {},
    wishes: {},
    sort: SORTS[0].key,
    arrival: ARRIVAL_DATES[0].value,
    view: VIEWS[0].key,
    compare: [],
    savedOnly: false,
  };
}

export function defaultState() {
  const state = createState();
  for (const facet of FACETS) {
    if (facet.defaultFilter) state.filters[facet.key] = { value: true };
  }
  return state;
}

// Een filter beperkt de resultaten pas als er een waarde, grens of optie is
// gekozen. Bij ja/nee en getallen verruimt `unknown` alleen een bestaand filter;
// bij keuzelijsten is "Onbekend" zelf een optie.
export function isActive(key, filter) {
  const facet = filterFacet(key);
  if (!facet || !filter) return false;
  switch (facet.type) {
    case "bool":
      return typeof filter.value === "boolean";
    case "number":
      return Number.isFinite(filter.min) || Number.isFinite(filter.max);
    default:
      return Boolean(filter.values?.length || filter.unknown);
  }
}

export function activeFilters(state) {
  return Object.entries(state.filters).filter(([key, filter]) => isActive(key, filter));
}

export function matchesFilter(camping, key, filter, arrival) {
  const value = valueOf(camping, key, arrival);
  if (value === null || value === undefined) return filter.unknown === true;
  switch (filterFacet(key).type) {
    case "bool":
      return value === filter.value;
    case "number":
      return (!Number.isFinite(filter.min) || value >= filter.min) && (!Number.isFinite(filter.max) || value <= filter.max);
    case "enum":
      return (filter.values ?? []).includes(value);
    case "multi":
      return value.some((option) => (filter.values ?? []).includes(option));
    default:
      return true;
  }
}

export function normalizeText(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

function searchableText(camping) {
  const parts = [camping.name, camping.region, camping.country, camping.notes];
  for (const [key, fact] of Object.entries(camping.facts ?? {})) {
    const facet = FACETS_BY_KEY.get(key);
    if (facet?.type === "text" || facet?.type === "enum") parts.push(fact.value);
    if (facet?.type === "multi") parts.push(...fact.value);
    if (fact.note) parts.push(fact.note);
  }
  return normalizeText(parts.filter(Boolean).join(" "));
}

const textCache = new WeakMap();

export function matchesText(camping, query) {
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  if (!textCache.has(camping)) textCache.set(camping, searchableText(camping));
  const text = textCache.get(camping);
  return terms.every((term) => text.includes(term));
}

// `except` laat één filter weg: zo tellen de opties van een kenmerk alsof dat
// kenmerk nog niet gefilterd is (zoals in de Tweakers Pricewatch).
export function filterCampings(campings, state, { except } = {}) {
  const filters = activeFilters(state).filter(([key]) => key !== except);
  return campings.filter((camping) => matchesText(camping, state.q ?? "")
    && filters.every(([key, filter]) => matchesFilter(camping, key, filter, state.arrival)));
}

export function facetOptions(facet, campings) {
  if (facet.options) return facet.options;
  const seen = new Set();
  for (const camping of campings) {
    const value = factValue(camping, facet.key);
    if (value === null) continue;
    for (const option of facet.type === "multi" ? value : [value]) seen.add(option);
  }
  return [...seen].sort((left, right) => String(left).localeCompare(String(right), "nl"));
}

// Teltallen per kenmerk, berekend over de campings die door alle andere
// filters komen. `known` telt over de hele catalogus en bepaalt of het filter
// getoond wordt.
export function facetCounts(campings, state) {
  const counts = {};
  for (const facet of FILTER_FACETS) {
    const base = filterCampings(campings, state, { except: facet.key });
    const values = base.map((camping) => valueOf(camping, facet.key, state.arrival));
    const known = campings.filter((camping) => valueOf(camping, facet.key, state.arrival) !== null).length;
    const unknown = values.filter((value) => value === null).length;
    const entry = { known, unknown, total: base.length };

    if (facet.type === "bool") {
      entry.yes = values.filter((value) => value === true).length;
      entry.no = values.filter((value) => value === false).length;
    } else if (facet.type === "number") {
      entry.values = values.filter((value) => value !== null);
      const all = campings.map((camping) => valueOf(camping, facet.key, state.arrival)).filter((value) => value !== null);
      entry.domain = all.length ? [Math.min(...all), Math.max(...all)] : null;
    } else {
      entry.options = facetOptions(facet, campings).map((option) => ({
        value: option,
        count: values.filter((value) => (facet.type === "multi" ? value?.includes(option) : value === option)).length,
      }));
    }
    counts[facet.key] = entry;
  }
  return counts;
}

export function wishScore(camping, wishes = {}) {
  const entries = Object.entries(wishes).filter(([, weight]) => weight > 0);
  if (!entries.length) return null;
  const result = { score: 0, matched: [], missing: [], unknown: [] };
  let total = 0;
  for (const [key, weight] of entries) {
    total += weight;
    const value = factValue(camping, key);
    if (value === true) {
      result.score += weight;
      result.matched.push(key);
    } else if (value === null) {
      result.unknown.push(key);
    } else {
      result.missing.push(key);
    }
  }
  result.score = Math.round((result.score / total) * 100) / 100;
  return result;
}

function sortKeys(state) {
  const number = (key) => (camping) => valueOf(camping, key, state.arrival);
  const distance = [number("distanceKm"), 1];
  switch (state.sort) {
    case "price-asc":
      return [[number("price"), 1], distance];
    case "price-desc":
      return [[number("price"), -1], distance];
    case "review":
      return [[number("reviewScore"), -1], [number("reviewCount"), -1], distance];
    case "slides":
      return [[number("slideCount"), -1], distance];
    case "match":
      if (Object.values(state.wishes ?? {}).some((weight) => weight > 0)) {
        return [[(camping) => wishScore(camping, state.wishes).score, -1], [number("reviewScore"), -1], distance];
      }
      return [distance];
    default:
      return [distance];
  }
}

// Sorteert op de gekozen volgorde. Onbekende waarden komen per sleutel achteraan;
// bij gelijke waarden blijft de volgorde van de catalogus staan.
export function sortCampings(campings, state) {
  const keys = sortKeys(state);
  const known = (value) => typeof value === "number" && Number.isFinite(value);
  return campings
    .map((camping, index) => ({ camping, index, values: keys.map(([read]) => read(camping)) }))
    .sort((left, right) => {
      for (const [position, [, direction]] of keys.entries()) {
        const leftValue = left.values[position];
        const rightValue = right.values[position];
        if (known(leftValue) !== known(rightValue)) return known(leftValue) ? -1 : 1;
        if (known(leftValue) && leftValue !== rightValue) return (leftValue - rightValue) * direction;
      }
      return left.index - right.index;
    })
    .map(({ camping }) => camping);
}

// Voor een lege resultatenlijst: welk filter levert, als je het weghaalt, de
// meeste campings op?
export function relaxations(campings, state) {
  return activeFilters(state)
    .map(([key]) => ({ key, count: filterCampings(campings, state, { except: key }).length }))
    .filter(({ count }) => count > 0)
    .sort((left, right) => right.count - left.count);
}
