// Zet de zoekstatus om naar een querystring en terug, zodat elke zoekopdracht
// deelbaar is en de terugknop werkt. Alleen wat afwijkt van de standaard komt
// in de URL.
//
//   ?q=bretagne                 vrije tekst
//   &pool=ja  &swimShortsBan=nee
//   &heatedToddlerPool=alle     standaardfilter uitgezet
//   &distanceKm=100..600  &price=..900
//   &country=Frankrijk,België
//   &onbekend=distanceKm,pool   ook campings zonder bekende waarde
//   &wens=lazyRiver:2,slides    wensen met gewicht (1 als het ontbreekt)
//   &sort=price-asc  &aankomst=2027-08-23
//   &weergave=kaart  &vergelijk=id-a,id-b  &bewaard=ja

import { MAX_COMPARE } from "./compare.mjs";
import {
  ARRIVAL_DATES,
  MAX_WISH_WEIGHT,
  SORTS,
  VIEWS,
  defaultState,
  filterFacet,
  isActive,
} from "./search.mjs";

const RESERVED = new Set(["q", "onbekend", "wens", "sort", "aankomst", "weergave", "vergelijk", "bewaard"]);

function formatNumber(value) {
  return Number.isFinite(value) ? String(value) : "";
}

function parseNumber(text) {
  if (text === "") return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

export function encodeState(state) {
  const defaults = defaultState();
  const params = new URLSearchParams();
  if (state.q?.trim()) params.set("q", state.q.trim());

  const keys = new Set([...Object.keys(defaults.filters), ...Object.keys(state.filters)]);
  for (const key of keys) {
    const facet = filterFacet(key);
    const filter = state.filters[key];
    if (!facet) continue;
    const active = isActive(key, filter);
    if (key in defaults.filters) {
      const isDefault = active && filter.value === defaults.filters[key].value;
      if (!active) params.set(key, "alle");
      if (isDefault) continue;
    }
    if (!active) continue;
    if (facet.type === "bool") params.set(key, filter.value ? "ja" : "nee");
    else if (facet.type === "number") params.set(key, `${formatNumber(filter.min)}..${formatNumber(filter.max)}`);
    else if (filter.values?.length) params.set(key, filter.values.join(","));
  }

  const unknown = Object.entries(state.filters).filter(([key, filter]) => filterFacet(key) && filter?.unknown).map(([key]) => key);
  if (unknown.length) params.set("onbekend", unknown.join(","));

  const wishes = Object.entries(state.wishes ?? {})
    .filter(([key, weight]) => filterFacet(key)?.type === "bool" && weight > 0)
    .map(([key, weight]) => (weight === 1 ? key : `${key}:${weight}`));
  if (wishes.length) params.set("wens", wishes.join(","));

  if (state.sort !== defaults.sort) params.set("sort", state.sort);
  if (state.arrival !== defaults.arrival) params.set("aankomst", state.arrival);
  if (state.view && state.view !== defaults.view) params.set("weergave", state.view);
  if (state.compare?.length) params.set("vergelijk", state.compare.join(","));
  if (state.savedOnly) params.set("bewaard", "ja");
  return params.toString();
}

export function decodeState(search) {
  const params = new URLSearchParams(search);
  const state = defaultState();
  state.q = params.get("q") ?? "";

  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue;
    const facet = filterFacet(key);
    if (!facet) continue;
    if (raw === "alle") {
      delete state.filters[key];
      continue;
    }
    if (facet.type === "bool") {
      if (raw === "ja" || raw === "nee") state.filters[key] = { value: raw === "ja" };
    } else if (facet.type === "number") {
      const [min, max, extra] = raw.split("..");
      if (extra !== undefined || max === undefined) continue;
      const range = { min: parseNumber(min), max: parseNumber(max) };
      if (range.min === undefined) delete range.min;
      if (range.max === undefined) delete range.max;
      if (Object.keys(range).length) state.filters[key] = range;
    } else {
      const values = raw.split(",").filter(Boolean);
      const allowed = facet.options ? values.filter((value) => facet.options.includes(value)) : values;
      if (allowed.length) state.filters[key] = { values: [...new Set(allowed)] };
    }
  }

  for (const key of (params.get("onbekend") ?? "").split(",")) {
    const facet = filterFacet(key);
    if (!facet) continue;
    const empty = facet.type === "enum" || facet.type === "multi" ? { values: [] } : {};
    state.filters[key] = { ...(state.filters[key] ?? empty), unknown: true };
  }

  for (const entry of (params.get("wens") ?? "").split(",")) {
    const [key, weightText] = entry.split(":");
    const weight = weightText === undefined ? 1 : Number(weightText);
    if (filterFacet(key)?.type !== "bool" || !Number.isInteger(weight) || weight < 1 || weight > MAX_WISH_WEIGHT) continue;
    state.wishes[key] = weight;
  }

  const sort = params.get("sort");
  if (SORTS.some(({ key }) => key === sort)) state.sort = sort;
  const arrival = params.get("aankomst");
  if (ARRIVAL_DATES.some(({ value }) => value === arrival)) state.arrival = arrival;
  const view = params.get("weergave");
  if (VIEWS.some(({ key }) => key === view)) state.view = view;
  const compare = (params.get("vergelijk") ?? "").split(",").filter((id) => /^[a-z0-9-]+$/.test(id));
  state.compare = [...new Set(compare)].slice(0, MAX_COMPARE);
  state.savedOnly = params.get("bewaard") === "ja";
  return state;
}
