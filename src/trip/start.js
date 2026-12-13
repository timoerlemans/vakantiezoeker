// Home screen: the current dealbreakers and the size of the stack.
import { count, formatEuro } from "./catalogue.js";
import { escapeHtml as esc } from "./dom.js";
import { currentDealbreakers, openWizard, wizardBusyBy } from "./wizard.js";

function summary(rules) {
  return [
    rules.maxDriveHours ? `rit tot ${rules.maxDriveHours} uur` : "rit maakt niet uit",
    rules.maxBudget ? `tot ${formatEuro(rules.maxBudget)} per week` : "budget maakt niet uit",
    rules.threeBedrooms ? "3 slaapkamers" : "slaapkamers maakt niet uit",
    rules.heatedToddlerPool ? "verwarmd peuterbad" : "peuterbad maakt niet uit",
  ];
}

export function renderStart(ctx) {
  const rules = currentDealbreakers(ctx.state);
  const busy = wizardBusyBy(ctx.state, ctx.me);
  const busyNote = busy ? `<p class="let-op">${esc(ctx.nameOf(busy))} stelt de dealbreakers in…</p>` : "";
  if (!rules) {
    ctx.app.innerHTML = `<h1>Hoi ${esc(ctx.nameOf(ctx.me))}</h1>
      <p class="sub">Eerst vier vragen over wat echt moet. Daarna swipet iedereen door de campings die overblijven.</p>
      ${busyNote}
      <button class="knop" type="button" id="wizard">${busy ? "Toch zelf instellen" : "Dealbreakers instellen"}</button>`;
  } else {
    const { total, unknownPrice } = count(ctx.campings, rules);
    const setBy = ctx.nameOf(ctx.state.settings.dealbreakers.by);
    ctx.app.innerHTML = `<h1>Hoi ${esc(ctx.nameOf(ctx.me))}</h1>
      <p class="sub">${total} campings om te swipen${unknownPrice ? `, waarvan ${unknownPrice} zonder bekende prijs` : ""}.</p>
      ${busyNote}
      <div class="paneel"><strong>Dealbreakers</strong>${setBy ? ` <small>(ingesteld door ${esc(setBy)})</small>` : ""}
        <ul class="lijst">${summary(rules).map((line) => `<li>${esc(line)}</li>`).join("")}</ul></div>
      <div class="knoppen kolom">
        <button class="knop" type="button" disabled>Begin met swipen <small>(komt eraan)</small></button>
        <button class="knop licht" type="button" id="wizard">Dealbreakers aanpassen</button>
      </div>`;
  }
  ctx.app.querySelector("#wizard").addEventListener("click", () => openWizard(ctx));
}
