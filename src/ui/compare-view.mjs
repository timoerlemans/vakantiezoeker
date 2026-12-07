// Vaste balk onderin met de campings die je vergelijkt, en een pagina
// (#vergelijken) met de vergelijkingstabel per kenmerkgroep.

import { MAX_COMPARE, bestIndexes, compareRows } from "../compare.mjs";
import { detailHref, element, link } from "./dom.mjs";
import { formatValue } from "./format.mjs";
import { createPhoto } from "./results.mjs";

function cellText(facet, value) {
  if (value === true) return "✓ Ja";
  if (value === false) return "✗ Nee";
  return formatValue(facet, value);
}

export function createCompareView({ bar, page }) {
  const barList = bar.querySelector(".compare-names");
  const openButton = bar.querySelector(".compare-open");
  const clearButton = bar.querySelector(".compare-clear");
  const table = page.querySelector(".compare-table");
  const differencesOnly = page.querySelector("#compare-differences");
  let campings = [];
  let context;

  function renderTable() {
    const groups = compareRows(campings, { arrival: context.arrival, onlyDifferences: differencesOnly.checked });
    const head = document.createElement("thead");
    const headRow = head.insertRow();
    headRow.append(element("td"));
    for (const camping of campings) {
      const cell = element("th", "compare-camping");
      cell.scope = "col";
      if (camping.photos?.[0]) cell.append(createPhoto(camping.photos[0], true));
      const remove = element("button", "text-button compare-remove", "Weghalen");
      remove.type = "button";
      remove.setAttribute("aria-label", `${camping.name} uit de vergelijking halen`);
      remove.addEventListener("click", () => context.toggleCompare(camping.id));
      cell.append(link(detailHref(camping), camping.name, "camping-link"), remove);
      headRow.append(cell);
    }
    const bodies = groups.map(({ label, rows }) => {
      const body = document.createElement("tbody");
      const groupRow = body.insertRow();
      const groupCell = element("th", "compare-group", label);
      groupCell.colSpan = campings.length + 1;
      groupCell.scope = "colgroup";
      groupRow.append(groupCell);
      for (const row of rows) {
        const tr = body.insertRow();
        if (row.differs) tr.className = "differs";
        const name = element("th", "", row.facet.label);
        name.scope = "row";
        tr.append(name);
        const best = bestIndexes(row);
        row.values.forEach((value, index) => {
          const cell = element("td", "", cellText(row.facet, value));
          if (value === null) cell.classList.add("is-unknown");
          if (best.has(index)) {
            cell.classList.add("is-best");
            cell.title = "Beste waarde in deze vergelijking";
          }
          tr.append(cell);
        });
      }
      return body;
    });
    table.replaceChildren(head, ...bodies);
    if (!bodies.length) {
      const body = document.createElement("tbody");
      const cell = element("td", "muted", "Op de bekende kenmerken zijn deze campings gelijk.");
      cell.colSpan = campings.length + 1;
      body.insertRow().append(cell);
      table.append(body);
    }
  }

  openButton.addEventListener("click", () => {
    window.location.hash = "vergelijken";
  });
  clearButton.addEventListener("click", () => context.clearCompare());
  differencesOnly.addEventListener("change", renderTable);

  return {
    update(selected, nextContext) {
      campings = selected;
      context = nextContext;
      bar.hidden = selected.length === 0 || !page.hidden;
      document.body.classList.toggle("has-compare-bar", !bar.hidden);
      barList.replaceChildren(...selected.map((camping) => element("li", "", camping.name)));
      openButton.textContent = `Vergelijk ${selected.length} van ${MAX_COMPARE}`;
      openButton.disabled = selected.length < 2;
      openButton.title = selected.length < 2 ? "Kies minstens twee campings" : "";
      if (!page.hidden) renderTable();
    },
    // De pagina kan alleen open met minstens twee campings.
    open() {
      if (campings.length < 2) return false;
      page.hidden = false;
      bar.hidden = true;
      document.body.classList.remove("has-compare-bar");
      renderTable();
      return true;
    },
    close() {
      page.hidden = true;
      bar.hidden = campings.length === 0;
      document.body.classList.toggle("has-compare-bar", !bar.hidden);
    },
  };
}
