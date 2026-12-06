// Filterpaneel in de stijl van de Tweakers Pricewatch: groepen die je kunt
// inklappen, live teltallen per optie, bereikfilters met een kleine
// histogram, "ook onbekend" per filter, wensen met een gewicht, en chips voor
// de actieve filters.
//
// Het paneel wordt één keer opgebouwd. Daarna zet update() de teltallen en de
// stand van elk invoerveld, zodat de focus en de cursor blijven staan.

import { factValue } from "../facets.mjs";
import {
  FILTER_FACETS,
  FILTER_GROUPS,
  MAX_WISH_WEIGHT,
  activeFilters,
  defaultState,
  facetOptions,
  filterFacet,
} from "../search.mjs";
import { formatRange, formatValue } from "./format.mjs";

const HISTOGRAM_BINS = 12;
let uniqueId = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function countBadge() {
  return element("span", "option-count");
}

function setCount(badge, count) {
  badge.textContent = `(${count})`;
}

function checkRow(label, role, value) {
  const row = element("label", "check-row");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.dataset.role = role;
  if (value !== undefined) input.value = value;
  const text = element("span", "option-label", label);
  const badge = countBadge();
  row.append(input, text, badge);
  return { row, input, badge };
}

function wishLabel(weight) {
  return weight ? "★".repeat(weight) : "☆";
}

function buildBool(facet, change) {
  const wrapper = element("div", "facet facet-bool");
  const line = element("div", "facet-line");
  const { row, input, badge } = checkRow(facet.label, "yes");
  const wish = element("button", "wish-button");
  wish.type = "button";
  line.append(row, wish);
  wrapper.append(line);

  if (facet.help) {
    const help = element("p", "facet-help", facet.help);
    help.id = `facet-help-${uniqueId += 1}`;
    input.setAttribute("aria-describedby", help.id);
    wrapper.append(help);
  }
  const unknown = checkRow("ook onbekend tonen", "unknown");
  unknown.row.classList.add("unknown-row");
  wrapper.append(unknown.row);

  input.addEventListener("change", () => change((state) => {
    if (input.checked) state.filters[facet.key] = { ...state.filters[facet.key], value: true };
    else delete state.filters[facet.key];
  }));
  unknown.input.addEventListener("change", () => change((state) => {
    state.filters[facet.key] = { ...state.filters[facet.key], unknown: unknown.input.checked || undefined };
    if (!unknown.input.checked) delete state.filters[facet.key].unknown;
  }));
  wish.addEventListener("click", () => change((state) => {
    const next = ((state.wishes[facet.key] ?? 0) + 1) % (MAX_WISH_WEIGHT + 1);
    if (next) state.wishes[facet.key] = next;
    else delete state.wishes[facet.key];
  }));

  return {
    element: wrapper,
    update(state, counts) {
      const filter = state.filters[facet.key];
      const value = filter?.value;
      input.checked = value === true;
      input.indeterminate = value === false;
      setCount(badge, counts.yes);
      const empty = counts.yes === 0 && value !== true;
      input.disabled = empty;
      row.classList.toggle("is-empty", empty);

      unknown.row.hidden = typeof value !== "boolean" || (counts.unknown === 0 && !filter?.unknown);
      unknown.input.checked = Boolean(filter?.unknown);
      setCount(unknown.badge, counts.unknown);

      const weight = state.wishes[facet.key] ?? 0;
      wish.textContent = wishLabel(weight);
      wish.setAttribute("aria-pressed", String(weight > 0));
      wish.setAttribute("aria-label", weight
        ? `Wens ${facet.label}, gewicht ${weight} van ${MAX_WISH_WEIGHT}. Klik om te verhogen of te verwijderen.`
        : `Maak ${facet.label} een wens`);
      wish.classList.toggle("is-wish", weight > 0);
    },
  };
}

function buildNumber(facet, change) {
  const wrapper = element("fieldset", "facet facet-number");
  const legend = element("legend", "", facet.label);
  if (facet.unit) legend.append(element("span", "facet-unit", ` (${facet.unit})`));
  const histogram = element("div", "histogram");
  histogram.setAttribute("aria-hidden", "true");
  const bars = Array.from({ length: HISTOGRAM_BINS }, () => histogram.appendChild(element("span", "histogram-bar")));

  const inputs = element("div", "range-inputs");
  const field = (label, role) => {
    const wrapperLabel = element("label", "range-field");
    wrapperLabel.append(element("span", "range-label", label));
    const input = document.createElement("input");
    input.type = "number";
    input.inputMode = "decimal";
    input.step = facet.step ?? "any";
    if (facet.min !== undefined) input.min = facet.min;
    if (facet.max !== undefined) input.max = facet.max;
    input.dataset.role = role;
    wrapperLabel.append(input);
    inputs.append(wrapperLabel);
    return input;
  };
  const minInput = field("Van", "min");
  const maxInput = field("Tot", "max");
  const unknown = checkRow("ook onbekend tonen", "unknown");
  unknown.row.classList.add("unknown-row");
  wrapper.append(legend, histogram, inputs, unknown.row);

  const readBound = (input) => (input.value !== "" && input.validity.valid ? input.valueAsNumber : undefined);
  const onInput = () => change((state) => {
    const filter = { ...state.filters[facet.key], min: readBound(minInput), max: readBound(maxInput) };
    for (const bound of ["min", "max", "unknown"]) if (filter[bound] === undefined) delete filter[bound];
    if (Object.keys(filter).length) state.filters[facet.key] = filter;
    else delete state.filters[facet.key];
  }, { replace: true });
  minInput.addEventListener("input", onInput);
  maxInput.addEventListener("input", onInput);
  unknown.input.addEventListener("change", () => change((state) => {
    const filter = { ...state.filters[facet.key] };
    if (unknown.input.checked) filter.unknown = true;
    else delete filter.unknown;
    state.filters[facet.key] = filter;
  }));

  return {
    element: wrapper,
    update(state, counts) {
      const filter = state.filters[facet.key] ?? {};
      for (const [input, bound] of [[minInput, "min"], [maxInput, "max"]]) {
        if (document.activeElement !== input) input.value = Number.isFinite(filter[bound]) ? filter[bound] : "";
      }
      const [low, high] = counts.domain ?? [0, 0];
      minInput.placeholder = formatValue({ ...facet, unit: undefined }, low);
      maxInput.placeholder = formatValue({ ...facet, unit: undefined }, high);

      const width = (high - low) / HISTOGRAM_BINS || 1;
      const bins = new Array(HISTOGRAM_BINS).fill(0);
      for (const value of counts.values) bins[Math.min(HISTOGRAM_BINS - 1, Math.floor((value - low) / width))] += 1;
      const tallest = Math.max(1, ...bins);
      bars.forEach((bar, index) => {
        const from = low + index * width;
        const to = from + width;
        bar.style.height = `${bins[index] ? 12 + (bins[index] / tallest) * 88 : 0}%`;
        const outside = (Number.isFinite(filter.min) && to <= filter.min) || (Number.isFinite(filter.max) && from > filter.max);
        bar.classList.toggle("is-outside", outside);
      });

      const active = Number.isFinite(filter.min) || Number.isFinite(filter.max);
      unknown.row.hidden = !active || (counts.unknown === 0 && !filter.unknown);
      unknown.input.checked = Boolean(filter.unknown);
      setCount(unknown.badge, counts.unknown);
    },
  };
}

function buildOptions(facet, campings, change) {
  const wrapper = element("fieldset", "facet facet-options");
  wrapper.append(element("legend", "", facet.label));
  const rows = facetOptions(facet, campings).map((option) => {
    const row = checkRow(facet.key === "country" ? option : option[0].toUpperCase() + option.slice(1), "option", option);
    row.input.addEventListener("change", () => change((state) => {
      const filter = { values: [], ...state.filters[facet.key] };
      const values = new Set(filter.values);
      if (row.input.checked) values.add(option);
      else values.delete(option);
      filter.values = [...values];
      state.filters[facet.key] = filter;
    }));
    wrapper.append(row.row);
    return { ...row, option };
  });
  const unknown = checkRow("Onbekend", "unknown");
  unknown.input.addEventListener("change", () => change((state) => {
    const filter = { values: [], ...state.filters[facet.key] };
    if (unknown.input.checked) filter.unknown = true;
    else delete filter.unknown;
    state.filters[facet.key] = filter;
  }));
  wrapper.append(unknown.row);

  return {
    element: wrapper,
    update(state, counts) {
      const filter = state.filters[facet.key];
      for (const row of rows) {
        const count = counts.options.find(({ value }) => value === row.option)?.count ?? 0;
        row.input.checked = Boolean(filter?.values?.includes(row.option));
        setCount(row.badge, count);
        const empty = count === 0 && !row.input.checked;
        row.input.disabled = empty;
        row.row.classList.toggle("is-empty", empty);
      }
      unknown.input.checked = Boolean(filter?.unknown);
      setCount(unknown.badge, counts.unknown);
      unknown.row.hidden = counts.unknown === 0 && !filter?.unknown;
    },
  };
}

// Een filter verschijnt pas als minstens één camping er een bekende waarde
// voor heeft. Een standaardfilter en een filter uit de URL blijven altijd zichtbaar.
function hasData(facet, campings) {
  if (facet.key === "price") return campings.some((camping) => Object.keys(camping.priceQuotes ?? {}).length);
  return campings.some((camping) => factValue(camping, facet.key) !== null);
}

export function createFilterPanel(form, campings, initialState, change) {
  const controls = new Map();
  const groups = [];
  const missing = [];

  const search = element("div", "control-group search-box");
  const searchLabel = element("label", "", "Zoeken");
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.id = searchLabel.htmlFor = "query";
  searchInput.placeholder = "Naam, regio, keten of notitie";
  searchInput.autocomplete = "off";
  searchInput.addEventListener("input", () => change((state) => {
    state.q = searchInput.value;
  }, { replace: true }));
  search.append(searchLabel, searchInput);
  form.append(search, element("p", "filter-hint wish-hint", "Klik ☆ bij een kenmerk om er een wens van te maken. Wensen filteren niet weg, maar bepalen de volgorde bij ‘Beste match’."));

  for (const group of FILTER_GROUPS) {
    const facets = FILTER_FACETS.filter((facet) => facet.group === group.key);
    const visible = facets.filter((facet) => facet.defaultFilter || hasData(facet, campings) || initialState.filters[facet.key]);
    missing.push(...facets.filter((facet) => !visible.includes(facet)).map(({ label }) => label));
    if (!visible.length) continue;

    const details = element("details", "filter-group");
    details.open = true;
    const summary = element("summary", "", group.label);
    const activeCount = element("span", "group-active-count");
    summary.append(activeCount);
    const primary = element("div", "filter-items");
    const more = element("div", "filter-items filter-more");
    details.append(summary, primary);

    for (const facet of visible) {
      const control = facet.type === "bool"
        ? buildBool(facet, change)
        : facet.type === "number"
          ? buildNumber(facet, change)
          : buildOptions(facet, campings, change);
      controls.set(facet.key, control);
      (facet.priority === "primary" ? primary : more).append(control.element);
    }

    const moreFacets = visible.filter((facet) => facet.priority !== "primary");
    let toggle;
    if (moreFacets.length) {
      more.id = `filter-more-${group.key}`;
      toggle = element("button", "text-button show-more");
      toggle.type = "button";
      toggle.setAttribute("aria-controls", more.id);
      toggle.addEventListener("click", () => {
        more.hidden = !more.hidden;
        toggle.dataset.userOpened = String(!more.hidden);
        updateToggle();
      });
      details.append(more, toggle);
    }
    const updateToggle = () => {
      if (!toggle) return;
      toggle.textContent = more.hidden ? `Toon ${moreFacets.length} meer` : "Toon minder";
      toggle.setAttribute("aria-expanded", String(!more.hidden));
    };
    more.hidden = true;
    updateToggle();
    groups.push({ group, details, activeCount, more, moreFacets, updateToggle, keys: visible.map(({ key }) => key) });
    form.append(details);
  }

  if (missing.length) {
    form.append(element("p", "filter-hint", `Nog zonder gegevens, dus nog niet filterbaar: ${missing.join(", ").toLowerCase()}.`));
  }

  return {
    update(state, counts) {
      if (document.activeElement !== searchInput) searchInput.value = state.q;
      for (const [key, control] of controls) control.update(state, counts[key]);
      const active = new Set(activeFilters(state).map(([key]) => key));
      for (const entry of groups) {
        const count = entry.keys.filter((key) => active.has(key) || state.wishes[key]).length;
        entry.activeCount.textContent = count ? ` · ${count} actief` : "";
        // Een actief filter onder "Toon meer" mag niet onzichtbaar zijn.
        if (entry.moreFacets.some(({ key }) => active.has(key) || state.wishes[key]) && entry.more.hidden) {
          entry.more.hidden = false;
          entry.updateToggle();
        }
      }
    },
  };
}

function describeFilter(key, filter) {
  const facet = filterFacet(key);
  const orUnknown = filter.unknown ? " (of onbekend)" : "";
  switch (facet.type) {
    case "bool":
      return `${facet.label}${filter.value ? "" : ": nee"}${orUnknown}`;
    case "number":
      return `${facet.label}: ${formatRange(facet, filter)}${orUnknown}`;
    default: {
      const values = [...(filter.values ?? []), ...(filter.unknown ? ["onbekend"] : [])];
      return `${facet.label}: ${values.join(", ")}`;
    }
  }
}

// Chips boven de resultaten: elk actief filter en elke wens, met een knop om
// hem weg te halen.
export function renderChips(container, state, change) {
  const defaults = defaultState();
  const chips = [];
  const chip = (text, label, remove, className = "") => {
    const button = element("button", `filter-chip ${className}`.trim());
    button.type = "button";
    button.append(element("span", "", text), element("span", "chip-remove", "×"));
    button.setAttribute("aria-label", `${label} verwijderen`);
    button.addEventListener("click", () => change(remove));
    chips.push(button);
  };

  if (state.q.trim()) chip(`“${state.q.trim()}”`, `Zoekterm ${state.q.trim()}`, (draft) => { draft.q = ""; });
  for (const [key, filter] of activeFilters(state)) {
    const text = describeFilter(key, filter);
    const isDefault = key in defaults.filters && filter.value === defaults.filters[key].value;
    chip(text, `Filter ${text}`, (draft) => { delete draft.filters[key]; }, isDefault ? "chip-default" : "");
  }
  for (const [key, weight] of Object.entries(state.wishes)) {
    const label = filterFacet(key).label;
    chip(`${"★".repeat(weight)} ${label}`, `Wens ${label}`, (draft) => { delete draft.wishes[key]; }, "chip-wish");
  }

  if (chips.length) {
    const clear = element("button", "text-button clear-all", "Wis alles");
    clear.type = "button";
    clear.addEventListener("click", () => change((draft) => {
      draft.q = "";
      draft.filters = {};
      draft.wishes = {};
    }));
    chips.push(clear);
  }
  container.replaceChildren(...chips);
  container.hidden = !chips.length;
}
