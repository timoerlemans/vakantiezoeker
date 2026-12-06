// Knoppen die op elke camping terugkomen: bewaren en vergelijken. Kaartjes,
// tabel, kaart en detailweergave gebruiken dezelfde knoppen, zodat ze overal
// hetzelfde werken.

import { MAX_COMPARE } from "../compare.mjs";
import { element } from "./dom.mjs";

export function createSaveButton(camping, { personal }) {
  const button = element("button", "save-button");
  button.type = "button";
  const sync = () => {
    const saved = personal.isSaved(camping.id);
    button.setAttribute("aria-pressed", String(saved));
    button.textContent = saved ? "♥ Bewaard" : "♡ Bewaar";
    button.setAttribute("aria-label", `${camping.name} ${saved ? "staat op je bewaarlijst" : "bewaren"}`);
  };
  sync();
  button.addEventListener("click", () => {
    personal.toggleSaved(camping.id);
    sync();
  });
  return button;
}

export function createCompareToggle(camping, { compareIds, toggleCompare }) {
  const label = element("label", "compare-toggle");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = compareIds.includes(camping.id);
  input.disabled = !input.checked && compareIds.length >= MAX_COMPARE;
  if (input.disabled) label.title = `Je vergelijkt al ${MAX_COMPARE} campings. Haal er eerst een weg.`;
  input.setAttribute("aria-label", `${camping.name} vergelijken`);
  input.addEventListener("change", () => toggleCompare(camping.id));
  label.append(input, element("span", "", "Vergelijk"));
  return label;
}

export function createCardActions(camping, context) {
  const actions = element("div", "camping-actions");
  actions.append(createSaveButton(camping, context), createCompareToggle(camping, context));
  return actions;
}
