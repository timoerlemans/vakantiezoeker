// Opstart: laadt de catalogus, leest de zoekstatus uit de URL en tekent het
// filterpaneel, de chips en de resultaten opnieuw bij elke wijziging.

import { toggleCompare } from "./compare.mjs";
import { factValue } from "./facets.mjs";
import { createPersonalStore } from "./personal.mjs";
import {
  ARRIVAL_DATES,
  SORTS,
  VIEWS,
  activeFilters,
  facetCounts,
  filterCampings,
  filterFacet,
  relaxations,
  sortCampings,
  wishScore,
} from "./search.mjs";
import { decodeState, encodeState } from "./url-state.mjs";
import { createCompareView } from "./ui/compare-view.mjs";
import { createDetailView } from "./ui/detail.mjs";
import { element } from "./ui/dom.mjs";
import { createFilterPanel, renderChips } from "./ui/filters.mjs";
import { plural } from "./ui/format.mjs";
import { createResultsMap } from "./ui/map.mjs";
import { createCampingCard } from "./ui/results.mjs";
import { createResultsTable } from "./ui/table.mjs";

const DETAIL_HASH = /^#camping\/(.+)$/;
const COMPARE_HASH = "#vergelijken";
const isPageHash = (hash) => DETAIL_HASH.test(hash) || hash === COMPARE_HASH;

function fillSelect(select, options) {
  select.replaceChildren(...options.map(({ value, label }) => new Option(label, value)));
}

function emptyState(campings, state, change) {
  const wrapper = element("div", "empty-state");
  const range = activeFilters(state).find(([, filter]) => Number.isFinite(filter.min) && Number.isFinite(filter.max) && filter.min > filter.max);
  let message = "Geen campings voldoen aan al deze filters.";
  if (range) message = `Bij ${filterFacet(range[0]).label.toLowerCase()} is de ondergrens hoger dan de bovengrens.`;
  else if (state.savedOnly && !campings.length) message = "Je bewaarlijst is nog leeg. Klik ♡ Bewaar bij een camping.";
  wrapper.append(element("p", "", message));

  const suggestions = relaxations(campings, state).slice(0, 3);
  const list = element("ul", "relaxations");
  for (const { key, count } of suggestions) {
    const button = element("button", "text-button", `Zonder ‘${filterFacet(key).label}’: ${plural(count, "camping", "campings")}`);
    button.type = "button";
    button.addEventListener("click", () => change((draft) => { delete draft.filters[key]; }));
    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  }
  if (state.savedOnly) {
    const button = element("button", "text-button", "Toon ook campings die niet bewaard zijn");
    button.type = "button";
    button.addEventListener("click", () => change((draft) => { draft.savedOnly = false; }));
    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  }
  if (list.childElementCount) wrapper.append(list);
  return wrapper;
}

const TYPING_DELAY_MS = 200;
const BEHIND_DRAWER = ".skip-link, .site-header, .search-notice, .search-context, .results, #compare-bar";

// Op smalle schermen is het filterpaneel een uitschuifpaneel. De knop onderin
// toont hoeveel resultaten de huidige filters geven en sluit het paneel.
function createFilterDrawer() {
  const openButton = document.querySelector("#open-filters");
  const closeButton = document.querySelector("#close-filters");
  const closeX = document.querySelector("#close-filters-x");
  const panel = document.querySelector("#filter-panel");
  const isOpen = () => document.body.classList.contains("filters-open");
  const setOpen = (open) => {
    document.body.classList.toggle("filters-open", open);
    // Alles achter het paneel is onbereikbaar zolang het open is, zodat Tab
    // en de schermlezer in het paneel blijven.
    for (const outside of document.querySelectorAll(BEHIND_DRAWER)) outside.inert = open;
    openButton.setAttribute("aria-expanded", String(open));
    // Het paneel is pas na de stijlwijziging zichtbaar en dus focusbaar.
    if (open) requestAnimationFrame(() => panel.querySelector("#filter-title + button, input, select")?.focus());
    else openButton.focus();
  };
  openButton.addEventListener("click", () => setOpen(true));
  closeButton.addEventListener("click", () => setOpen(false));
  closeX.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen()) setOpen(false);
  });
  // Een klik op de verduisterde achtergrond sluit het paneel.
  document.addEventListener("click", (event) => {
    if (isOpen() && !panel.contains(event.target) && !openButton.contains(event.target)) setOpen(false);
  });
  // Wordt het venster breed, dan is het paneel weer gewoon zichtbaar.
  window.matchMedia("(min-width: 761px)").addEventListener("change", (query) => {
    if (query.matches && isOpen()) setOpen(false);
  });
  return {
    update(resultCount, filterCount) {
      closeButton.textContent = `Toon ${plural(resultCount, "resultaat", "resultaten")}`;
      openButton.textContent = filterCount ? `Filters (${filterCount})` : "Filters";
    },
  };
}

async function initialize() {
  const $ = (selector) => document.querySelector(selector);
  const form = $("#filters");
  const sortSelect = $("#sort-order");
  const arrivalSelect = $("#price-arrival");
  const chips = $("#active-filters");
  const list = $("#camping-list");
  const tableContainer = $("#camping-table");
  const mapContainer = $("#camping-map");
  const mapNote = $("#map-note");
  const viewSwitch = $("#view-switch");
  const savedOnly = $("#saved-only");
  const savedCount = $("#saved-count");
  const resultCount = $("#result-count");
  const status = $("#page-status");
  const searchView = $("#search-view");
  const detail = createDetailView($("#camping-detail"));
  const compareView = createCompareView({ bar: $("#compare-bar"), page: $("#compare-page") });
  const personal = createPersonalStore();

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
  const byId = new Map(campings.map((camping) => [camping.id, camping]));

  let state = decodeState(window.location.search);
  fillSelect(sortSelect, SORTS.map(({ key, label }) => ({ value: key, label })));
  fillSelect(arrivalSelect, ARRIVAL_DATES);
  const viewButtons = VIEWS.map(({ key, label }) => {
    const button = element("button", "view-button", label);
    button.type = "button";
    button.dataset.view = key;
    button.addEventListener("click", () => change((draft) => { draft.view = key; }));
    return button;
  });
  viewSwitch.append(...viewButtons);

  // Elke wijziging werkt op een kopie van de status. Typen vervangt de
  // huidige geschiedenisstap; een klik maakt een nieuwe, zodat de terugknop
  // de vorige zoekopdracht teruggeeft. Op een detail- of vergelijkpagina
  // vervangt elke wijziging de stap, zodat 'terug' de pagina sluit.
  // Typen (replace) tekent pas na een korte pauze opnieuw, zodat de
  // teltallen en resultaten niet bij elke toetsaanslag opnieuw worden berekend
  // en de schermlezer niet elke tussenstand voorleest.
  let pendingRender = null;
  let activePage = null;
  const scheduleRender = (delay) => {
    clearTimeout(pendingRender);
    pendingRender = delay ? setTimeout(render, delay) : null;
    if (!delay) render();
  };
  const change = (mutate, { replace = false } = {}) => {
    const draft = structuredClone(state);
    mutate(draft);
    const query = encodeState(draft);
    if (query === encodeState(state) && draft.q === state.q) return;
    state = draft;
    const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history[replace || activePage ? "replaceState" : "pushState"](null, "", url);
    scheduleRender(replace ? TYPING_DELAY_MS : 0);
  };

  const context = () => ({
    personal,
    arrival: state.arrival,
    compareIds: state.compare.filter((id) => byId.has(id)),
    toggleCompare: (id) => change((draft) => { draft.compare = toggleCompare(draft.compare.filter((other) => byId.has(other)), id); }),
    clearCompare: () => change((draft) => { draft.compare = []; }),
  });

  const panel = createFilterPanel(form, campings, state, change);
  const drawer = createFilterDrawer();
  let resultsMap;

  async function showMap(results, currentContext) {
    try {
      resultsMap ??= createResultsMap(mapContainer);
      (await resultsMap).update(results, currentContext);
    } catch (error) {
      mapContainer.replaceChildren(element("p", "empty-state", "De kaart kon niet worden geladen."));
      console.error(error);
    }
  }

  function render() {
    const pool = state.savedOnly ? campings.filter((camping) => personal.isSaved(camping.id)) : campings;
    const counts = facetCounts(pool, state);
    panel.update(state, counts);
    renderChips(chips, state, change);
    sortSelect.value = state.sort;
    arrivalSelect.value = state.arrival;
    savedOnly.checked = state.savedOnly;
    savedCount.textContent = `(${personal.saved().size})`;
    for (const button of viewButtons) button.setAttribute("aria-pressed", String(button.dataset.view === state.view));

    const results = sortCampings(filterCampings(pool, state), state);
    const highlighted = new Set([...activeFilters(state).map(([key]) => key), ...Object.keys(state.wishes)]);
    const hasWishes = Object.keys(state.wishes).length > 0;
    const matches = hasWishes ? new Map(results.map((camping) => [camping.id, wishScore(camping, state.wishes)])) : null;
    const currentContext = context();

    list.hidden = state.view !== "kaartjes";
    tableContainer.hidden = state.view !== "tabel";
    mapContainer.hidden = mapNote.hidden = state.view !== "kaart";
    list.replaceChildren();
    tableContainer.replaceChildren();
    if (!results.length) {
      (state.view === "tabel" ? tableContainer : list).append(emptyState(pool, state, change));
      list.hidden = state.view === "tabel";
    } else if (state.view === "kaartjes") {
      list.append(...results.map((camping) => createCampingCard(camping, {
        arrivalDate: state.arrival,
        match: matches?.get(camping.id) ?? null,
        highlighted,
        context: currentContext,
      })));
    } else if (state.view === "tabel") {
      tableContainer.append(createResultsTable(results, { context: currentContext, highlighted, matches }));
    }
    if (state.view === "kaart") showMap(results, currentContext);

    compareView.update(currentContext.compareIds.map((id) => byId.get(id)), currentContext);
    if (detail.campingId) detail.refresh(byId.get(detail.campingId), currentContext);
    if (activePage === "compare" && currentContext.compareIds.length < 2) closePage();

    const priced = results.filter((camping) => camping.priceQuotes?.[state.arrival]).length;
    const reviewed = results.filter((camping) => factValue(camping, "reviewScore") !== null).length;
    resultCount.textContent = `${plural(results.length, "camping", "campings")} van ${campings.length} · ${priced} met prijs · ${reviewed} met reviews`;
    drawer.update(results.length, activeFilters(state).length);
  }

  // Detail- en vergelijkpagina via het hekje (#camping/<id>, #vergelijken).
  // Ze vervangen de zoekresultaten in de pagina zelf, zonder modal: op mobiel
  // scrol je gewoon door en gaat de terugknop van de browser of telefoon
  // terug naar de resultaten, op dezelfde scrollpositie. Kwam de gebruiker
  // via een link op de pagina, dan gaat 'Terug' terug in de geschiedenis; bij
  // een gedeelde link verdwijnt alleen het hekje.
  let openedInPage = false;
  let resultsScroll = 0;
  function syncPage() {
    const match = DETAIL_HASH.exec(window.location.hash);
    const camping = match && byId.get(decodeURIComponent(match[1]));
    if (!camping) detail.close();
    if (window.location.hash !== COMPARE_HASH) compareView.close();
    const page = camping ? "detail" : window.location.hash === COMPARE_HASH && compareView.open() ? "compare" : null;
    if (camping) detail.open(camping, context());
    if (page && !activePage) resultsScroll = window.scrollY;
    searchView.hidden = page !== null;
    if (page) {
      window.scrollTo(0, 0);
      $(page === "detail" ? "#camping-detail-title" : "#compare-title").focus({ preventScroll: true });
    } else if (activePage) {
      window.scrollTo(0, resultsScroll);
    }
    activePage = page;
    // Een hekje zonder geldige pagina (onbekende camping, te weinig om te
    // vergelijken) verdwijnt.
    if (!page && isPageHash(window.location.hash)) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }
  function closePage() {
    if (openedInPage) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    syncPage();
  }
  for (const button of document.querySelectorAll(".page-back")) button.addEventListener("click", closePage);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activePage && !event.target.closest?.("input, textarea, select")) closePage();
  });
  window.addEventListener("hashchange", () => {
    openedInPage = isPageHash(window.location.hash);
    syncPage();
  });

  personal.subscribe(() => {
    savedCount.textContent = `(${personal.saved().size})`;
    if (state.savedOnly) render();
  });

  sortSelect.addEventListener("change", () => change((draft) => { draft.sort = sortSelect.value; }));
  arrivalSelect.addEventListener("change", () => change((draft) => { draft.arrival = arrivalSelect.value; }));
  savedOnly.addEventListener("change", () => change((draft) => { draft.savedOnly = savedOnly.checked; }));
  form.addEventListener("submit", (event) => event.preventDefault());
  $("#reset-filters").addEventListener("click", () => change((draft) => {
    const next = decodeState("");
    draft.q = next.q;
    draft.filters = next.filters;
  }));
  // Alleen het hekje veranderen (detailweergave openen of sluiten) geeft ook
  // een popstate; dan blijft de resultatenlijst staan.
  window.addEventListener("popstate", () => {
    const next = decodeState(window.location.search);
    if (encodeState(next) === encodeState(state) && next.q === state.q) return;
    state = next;
    render();
  });

  render();
  syncPage();
  status.textContent = "Campings geladen.";
}

initialize();
