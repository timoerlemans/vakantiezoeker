// Compacte specificatietabel: één rij per camping, vaste kolommen plus de
// kenmerken waarop gefilterd wordt of die als wens gelden.

import { FACETS_BY_KEY, factValue } from "../facets.mjs";
import { PRICE_FACET, valueOf } from "../search.mjs";
import { createCompareToggle, createSaveButton } from "./actions.mjs";
import { detailHref, element, link } from "./dom.mjs";
import { formatValue } from "./format.mjs";

const BASE_COLUMNS = ["distanceKm", "price", "reviewScore", "slides", "toddlerWaterPark", "heatedToddlerPool", "heatedOutdoorPools", "airConditioning"];

function facetOf(key) {
  return key === "price" ? PRICE_FACET : FACETS_BY_KEY.get(key);
}

function shortValue(facet, value) {
  if (value === true) return "✓";
  if (value === false) return "✗";
  if (value === null) return "?";
  return formatValue(facet, value);
}

export function createResultsTable(campings, { context, highlighted, matches }) {
  const columns = [...BASE_COLUMNS, ...[...highlighted].filter((key) => !BASE_COLUMNS.includes(key) && key !== "country" && facetOf(key))];
  const wrapper = element("div", "table-scroll");
  wrapper.tabIndex = 0;
  wrapper.setAttribute("role", "region");
  wrapper.setAttribute("aria-label", "Resultaten als tabel");
  const table = element("table", "results-table");

  const headRow = document.createElement("tr");
  headRow.append(element("th", "", "Camping"));
  if (matches) headRow.append(element("th", "numeric", "Match"));
  for (const key of columns) {
    const cell = element("th", "", facetOf(key).label);
    cell.scope = "col";
    if (highlighted.has(key)) cell.classList.add("is-filtered");
    headRow.append(cell);
  }
  headRow.append(element("th", "", "Bewaren en vergelijken"));
  table.createTHead().append(headRow);

  const body = table.createTBody();
  for (const camping of campings) {
    const row = document.createElement("tr");
    const name = element("th", "camping-cell");
    name.scope = "row";
    name.append(link(detailHref(camping), camping.name, "camping-link"), element("span", "table-country", camping.country ?? "Onbekend"));
    row.append(name);
    if (matches) {
      const match = matches.get(camping.id);
      row.append(element("td", "numeric", match ? `${Math.round(match.score * 100)}%` : "–"));
    }
    for (const key of columns) {
      const facet = facetOf(key);
      const value = key === "price" ? valueOf(camping, key, context.arrival) : factValue(camping, key);
      const cell = element("td", "", shortValue(facet, value));
      if (facet.type === "number" || key === "price") cell.classList.add("numeric");
      if (value === true) cell.classList.add("is-yes");
      if (value === false) cell.classList.add("is-no");
      if (value === null) cell.classList.add("is-unknown");
      if (typeof value === "boolean" || value === null) cell.setAttribute("aria-label", value === null ? "Onbekend" : value ? "Ja" : "Nee");
      row.append(cell);
    }
    const actions = element("td", "table-actions");
    actions.append(createSaveButton(camping, context), createCompareToggle(camping, context));
    row.append(actions);
    body.append(row);
  }
  wrapper.append(table);
  return wrapper;
}
