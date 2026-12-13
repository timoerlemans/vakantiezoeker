// Home screen: the current dealbreakers and the size of the stack.
import { count, formatEuro } from "./catalogue.js";
import { escapeHtml as esc } from "./dom.js";
import { resetMySwipes, swipeProgress } from "./swipe.js";
import { checksFrom, matches } from "./verdicts.js";
import { currentDealbreakers, openWizard, wizardBusyBy } from "./wizard.js";

function summary(rules) {
  return [
    rules.maxDriveHours ? `rit tot ${rules.maxDriveHours} uur` : "rit maakt niet uit",
    rules.maxBudget ? `tot ${formatEuro(rules.maxBudget)} per week` : "budget maakt niet uit",
    rules.threeBedrooms ? "3 slaapkamers" : "slaapkamers maakt niet uit",
    rules.heatedToddlerPool ? "verwarmd peuterbad" : "peuterbad maakt niet uit",
  ];
}

function swipeLabel({ done, total }) {
  if (!done) return "Begin met swipen";
  if (done === total) return "Klaar met swipen";
  return `Verder met swipen (nog ${total - done})`;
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
    const checks = checksFrom(ctx.state.settings);
    const { total, unknownPrice } = count(ctx.campings, rules, checks);
    const matchCount = matches(ctx.campings, rules, ctx.state.verdicts, checks).length;
    const setBy = ctx.nameOf(ctx.state.settings.dealbreakers.by);
    const mine = swipeProgress(ctx);
    const everyone = ctx.state.participants.map((participant) => {
      const { done } = swipeProgress(ctx, participant.id);
      return `<li>${esc(participant.name)}: ${done === total ? "klaar" : done ? `${done} van ${total}` : "nog niet begonnen"}</li>`;
    }).join("");
    ctx.app.innerHTML = `<h1>Hoi ${esc(ctx.nameOf(ctx.me))}</h1>
      <p class="sub">${total} campings om te swipen${unknownPrice ? `, waarvan ${unknownPrice} zonder bekende prijs` : ""}.</p>
      ${busyNote}
      <div class="paneel"><strong>Dealbreakers</strong>${setBy ? ` <small>(ingesteld door ${esc(setBy)})</small>` : ""}
        <ul class="lijst">${summary(rules).map((line) => `<li>${esc(line)}</li>`).join("")}</ul></div>
      <div class="paneel"><strong>Swipen</strong><ul class="lijst">${everyone}</ul></div>
      <div class="knoppen kolom">
        <button class="knop" type="button" id="swipen">${swipeLabel(mine)}</button>
        <button class="knop licht" type="button" id="matches">${matchCount ? `Matches (${matchCount})` : "Matches"}</button>
        <button class="knop licht" type="button" id="wizard">Dealbreakers aanpassen</button>
      </div>
      ${mine.done ? `<p class="midden reset"><button class="link" type="button" id="reset">Mijn swipes wissen en opnieuw beginnen</button></p>` : ""}`;
  }
  ctx.app.querySelector("#reset")?.addEventListener("click", async (event) => {
    const { done } = swipeProgress(ctx);
    if (!confirm(`Al je ${done} oordelen wissen en opnieuw swipen? De oordelen van de anderen blijven staan.`)) return;
    event.target.disabled = true;
    event.target.textContent = "Bezig met wissen…";
    await resetMySwipes(ctx);
  });
  ctx.app.querySelector("#wizard").addEventListener("click", () => openWizard(ctx));
  ctx.app.querySelector("#matches")?.addEventListener("click", () => {
    ctx.view = "matches";
    ctx.render();
  });
  ctx.app.querySelector("#swipen")?.addEventListener("click", () => {
    ctx.view = "swipe";
    ctx.render();
  });
}
