// Opstart: laadt de catalogus, leest de zoekstatus uit de URL en tekent het
// filterpaneel, de chips en de resultaten opnieuw bij elke wijziging.

import { factValue } from "./facets.mjs";
import {
  ARRIVAL_DATES,
  SORTS,
  activeFilters,
  facetCounts,
  filterCampings,
  filterFacet,
  relaxations,
  sortCampings,
  wishScore,
} from "./search.mjs";
import { decodeState, encodeState } from "./url-state.mjs";
import { createFilterPanel, renderChips } from "./ui/filters.mjs";
import { plural } from "./ui/format.mjs";
import { createCampingCard, initializePhotoViewer } from "./ui/results.mjs";

function fillSelect(select, options) {
  select.replaceChildren(...options.map(({ value, label }) => new Option(label, value)));
}

function emptyState(campings, state, change) {
  const wrapper = document.createElement("div");
  wrapper.className = "empty-state";
  const message = document.createElement("p");
  const range = activeFilters(state).find(([, filter]) => Number.isFinite(filter.min) && Number.isFinite(filter.max) && filter.min > filter.max);
  message.textContent = range
    ? `Bij ${filterFacet(range[0]).label.toLowerCase()} is de ondergrens hoger dan de bovengrens.`
    : "Geen campings voldoen aan al deze filters.";
  wrapper.append(message);

  const suggestions = relaxations(campings, state).slice(0, 3);
  if (suggestions.length) {
    const list = document.createElement("ul");
    list.className = "relaxations";
    for (const { key, count } of suggestions) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-button";
      button.textContent = `Zonder ‘${filterFacet(key).label}’: ${plural(count, "camping", "campings")}`;
      button.addEventListener("click", () => change((draft) => { delete draft.filters[key]; }));
      item.append(button);
      list.append(item);
    }
    wrapper.append(list);
  }
  return wrapper;
}

async function initialize() {
  const form = document.querySelector("#filters");
  const sortSelect = document.querySelector("#sort-order");
  const arrivalSelect = document.querySelector("#price-arrival");
  const chips = document.querySelector("#active-filters");
  const list = document.querySelector("#camping-list");
  const resultCount = document.querySelector("#result-count");
  const status = document.querySelector("#page-status");
  const openPhotos = initializePhotoViewer(document.querySelector("#photo-viewer"));

  let campings;
  try {
    const response = await fetch("./campings.json");
    if (!response.ok) throw new Error(`Laden mislukt (${response.status})`);
    campings = await response.json();
  } catch (error) {
    status.textContent = "De campings konden niet worden geladen. Start de pagina volgens de README met de lokale webserver.";
    resultCount.textContent = "Laden mislukt";
    console.error(error);
    return;
  }

  let state = decodeState(window.location.search);
  fillSelect(sortSelect, SORTS.map(({ key, label }) => ({ value: key, label })));
  fillSelect(arrivalSelect, ARRIVAL_DATES);

  // Elke wijziging werkt op een kopie van de status. Typen vervangt de
  // huidige geschiedenisstap; een klik maakt een nieuwe, zodat de terugknop
  // de vorige zoekopdracht teruggeeft.
  const change = (mutate, { replace = false } = {}) => {
    const draft = structuredClone(state);
    mutate(draft);
    const query = encodeState(draft);
    if (query === encodeState(state) && draft.q === state.q) return;
    state = draft;
    const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    render();
  };

  const panel = createFilterPanel(form, campings, state, change);

  function render() {
    const counts = facetCounts(campings, state);
    panel.update(state, counts);
    renderChips(chips, state, change);
    sortSelect.value = state.sort;
    arrivalSelect.value = state.arrival;

    const results = sortCampings(filterCampings(campings, state), state);
    const highlighted = new Set([
      ...activeFilters(state).map(([key]) => key),
      ...Object.keys(state.wishes),
    ]);
    const hasWishes = Object.keys(state.wishes).length > 0;
    list.replaceChildren(...results.map((camping) => createCampingCard(camping, {
      openPhotos,
      arrivalDate: state.arrival,
      match: hasWishes ? wishScore(camping, state.wishes) : null,
      highlighted,
    })));
    if (!results.length) list.append(emptyState(campings, state, change));

    const priced = results.filter((camping) => camping.priceQuotes?.[state.arrival]).length;
    const reviewed = results.filter((camping) => factValue(camping, "reviewScore") !== null).length;
    resultCount.textContent = `${plural(results.length, "camping", "campings")} van ${campings.length} · ${priced} met prijs · ${reviewed} met reviews`;
  }

  sortSelect.addEventListener("change", () => change((draft) => { draft.sort = sortSelect.value; }));
  arrivalSelect.addEventListener("change", () => change((draft) => { draft.arrival = arrivalSelect.value; }));
  form.addEventListener("submit", (event) => event.preventDefault());
  document.querySelector("#reset-filters").addEventListener("click", () => change((draft) => {
    const next = decodeState("");
    draft.q = next.q;
    draft.filters = next.filters;
  }));
  window.addEventListener("popstate", () => {
    state = decodeState(window.location.search);
    render();
  });

  render();
  status.textContent = "Campings geladen.";
}

initialize();
