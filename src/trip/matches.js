// Match page: the matches with open questions, the way to the duels and "Eén stem" (#27).
import { FEATURES, assess, factValue } from "./catalogue.js";
import { chips, orderedPhotos, quickLine } from "./card.js";
import { escapeHtml as esc } from "./dom.js";
import { MIN_MATCHES_FOR_DUELS, duelSetup, duelStatus, jointRanking, motivation } from "./duel-screen.js";
import { profiles } from "./duels.js";
import { failedPhotos, openLightbox } from "../lightbox.js";
import { checkKey, checksFrom, singleVotes, verdictIndex } from "./verdicts.js";
import { currentDealbreakers } from "./wizard.js";

const VERDICT_CLASS = { like: "like", nope: "nope" };
const verdictMark = (kind) => (kind === "like" ? "♥" : kind === "nope" ? "✕" : "nog niet");

function whoThinksWhat(ctx, byParticipant) {
  return ctx.state.participants
    .map((participant) => `<span class="${VERDICT_CLASS[byParticipant?.get(participant.id)] ?? "open"}">${esc(participant.name)} ${verdictMark(byParticipant?.get(participant.id))}</span>`)
    .join(" · ");
}

// Features to check by hand: the dealbreakers that are still unknown for this camping.
function openQuestions(ctx, camping, checks) {
  const rules = currentDealbreakers(ctx.state);
  return Object.entries(FEATURES)
    .filter(([key, feature]) => rules[key] && (checks[camping.id]?.[key] ?? factValue(camping, feature.fact)) === null)
    .map(([key, feature]) => ({ key, question: feature.question }));
}

function matchCard(ctx, camping, index, checks, joint) {
  const photo = orderedPhotos(camping).find((item) => !failedPhotos.has(item.src));
  const questions = openQuestions(ctx, camping, checks);
  return `<article class="match">
    ${photo ? `<button class="foto-knop" type="button" data-fotos="${esc(camping.id)}" aria-label="${esc(`Foto’s van ${camping.name} groot bekijken`)}"><img src="${esc(photo.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>` : ""}
    <div class="match-tekst">
      <h2>${esc(camping.name)}</h2>
      <p class="waar">${esc(camping.region)} · ${esc(camping.country)}</p>
      <p class="wie-vindt">${whoThinksWhat(ctx, index.get(camping.id))}</p>
      ${joint ? jointLine(joint, camping) : ""}
      <div class="chips">${chips(camping)}</div>
      <p class="snel">${esc(quickLine(camping))}</p>
      ${questions.map(({ key, question }) => `<div class="nakijken">
        <span>Nakijken: <strong>${esc(question)}</strong>${camping.bookingUrl ? ` <a href="${esc(camping.bookingUrl)}" target="_blank" rel="noopener noreferrer">website</a>` : ""}</span>
        <span class="nakijk-knoppen">
          <button class="knopje" type="button" data-check="${esc(camping.id)}" data-key="${key}" data-value="true">klopt</button>
          <button class="knopje" type="button" data-check="${esc(camping.id)}" data-key="${key}" data-value="false">klopt niet</button>
        </span>
      </div>`).join("")}
    </div>
  </article>`;
}

// Place in the joint ranking, everyone's own place and, for the top 3, why.
function jointLine(joint, camping) {
  const position = joint.order.findIndex((row) => row.id === camping.id);
  const row = joint.order[position];
  const places = joint.ready.map((participant, i) => `${esc(participant.name)} ${row.places[i]}e`).join(" · ");
  return `<p class="samen-plek"><strong>Samen ${position + 1}e</strong> · ${places}</p>
    ${position < 3 ? `<p class="snel">${esc(motivation(camping, joint.weights, joint.data))}</p>` : ""}`;
}

function duelsBlock(ctx, setup) {
  const count = setup.found.length;
  const reason = setup.open
    ? `Kan zodra je klaar bent met swipen (nog ${setup.open}).`
    : count < MIN_MATCHES_FOR_DUELS
      ? `Kan vanaf ${MIN_MATCHES_FOR_DUELS} matches; nu ${count}.`
      : "";
  const data = setup.ready ? profiles(setup.found) : null;
  const mine = duelStatus(ctx, ctx.me, data);
  const label = mine === "klaar" ? "Jouw top 3" : mine === "nog niet begonnen" ? "Naar de duels" : "Verder met de duels";
  const status = ctx.state.participants.map((participant) => `${esc(participant.name)}: ${esc(duelStatus(ctx, participant.id, data))}`).join(" · ");
  return `<div class="paneel duels-blok">
    <button class="knop" type="button" id="naar-duels"${setup.ready ? "" : " disabled"}>${label}</button>
    <p class="sub klein">${reason ? esc(reason) : `In duels kies je steeds tussen twee matches. Daaruit volgt jouw top 3 en, zodra twee van jullie klaar zijn, de samen-uitslag.<br>${status}`}</p>
    ${setup.open ? `<button class="knop licht" type="button" id="verder-swipen">Verder met swipen</button>` : ""}
  </div>`;
}

function singleVoteRow(ctx, camping, index) {
  const mine = index.get(camping.id)?.get(ctx.me);
  return `<li>
    <span><strong>${esc(camping.name)}</strong><br><small>${whoThinksWhat(ctx, index.get(camping.id))}</small></span>
    <span class="nakijk-knoppen">
      <button class="knopje${mine === "nope" ? " gekozen" : ""}" type="button" aria-pressed="${mine === "nope"}" data-verdict="${esc(camping.id)}" data-kind="nope" aria-label="Niet leuk">✕</button>
      <button class="knopje${mine === "like" ? " gekozen" : ""}" type="button" aria-pressed="${mine === "like"}" data-verdict="${esc(camping.id)}" data-kind="like" aria-label="Leuk">♥</button>
    </span>
  </li>`;
}

function droppedRow(ctx, camping, checks) {
  const failed = Object.entries(checks[camping.id] ?? {}).filter(([, value]) => value === false).map(([key]) => FEATURES[key]?.question.replace("?", "") ?? key);
  return `<li><span>${esc(camping.name)} <small>(geen ${esc(failed.join(", "))})</small></span>
    <button class="link" type="button" data-undo-check="${esc(camping.id)}">terugzetten</button></li>`;
}

export function renderMatches(ctx) {
  const rules = currentDealbreakers(ctx.state);
  if (!rules) { ctx.view = null; return ctx.render(); }
  const checks = checksFrom(ctx.state.settings);
  const index = verdictIndex(ctx.state.verdicts);
  const setup = duelSetup(ctx);
  const joint = jointRanking(ctx, setup.found);
  const found = joint ? joint.order.map(({ id }) => setup.found.find((camping) => camping.id === id)) : setup.found;
  const single = singleVotes(ctx.campings, rules, ctx.state.verdicts, checks);
  const dropped = ctx.campings.filter((camping) => assess(camping, rules).keep && !assess(camping, rules, checks[camping.id]).keep);

  ctx.app.innerHTML = `<div class="swipe-kop"><button class="link" type="button" id="naar-start">‹ terug</button><span></span></div>
    <h1>${found.length ? `${found.length} ${found.length === 1 ? "match" : "matches"}` : "Nog geen matches"}</h1>
    <p class="sub">${joint
      ? `Op volgorde van de samen-uitslag van ${esc(joint.ready.map((participant) => participant.name).join(" en "))}. Bovenaan staat de camping waar wie hem het minst ziet zitten nog het blijst mee is.`
      : found.length ? "Campings die minstens twee van jullie leuk vinden, met de meeste ♥ bovenaan." : "Een match is een camping die minstens twee van jullie leuk vinden."}</p>
    ${joint ? `<button class="knop finale-knop" type="button" id="naar-finale">${ctx.state.settings.booked ? "Geboekt: bekijk de finale" : "Naar de finale"}</button>${duelsBlock(ctx, setup)}` : ""}
    ${found.map((camping) => matchCard(ctx, camping, index, checks, joint)).join("")}
    ${joint ? "" : duelsBlock(ctx, setup)}
    ${single.length ? `<section class="een-stem"><h2>Eén stem</h2>
      <p class="sub klein">Campings die precies één van jullie leuk vindt. Je kunt je oordeel hier nog omzetten.</p>
      <ul>${single.map((camping) => singleVoteRow(ctx, camping, index)).join("")}</ul></section>` : ""}
    ${dropped.length ? `<section class="een-stem"><h2>Afgevallen na nakijken</h2><ul>${dropped.map((camping) => droppedRow(ctx, camping, checks)).join("")}</ul></section>` : ""}`;

  ctx.app.querySelector("#naar-start").addEventListener("click", () => { ctx.view = null; ctx.render(); });
  ctx.app.querySelector("#naar-duels")?.addEventListener("click", () => { ctx.view = "duels"; ctx.render(); window.scrollTo(0, 0); });
  ctx.app.querySelector("#naar-finale")?.addEventListener("click", () => { ctx.view = "finale"; ctx.render(); window.scrollTo(0, 0); });
  ctx.app.querySelector("#verder-swipen")?.addEventListener("click", () => { ctx.view = "swipe"; ctx.render(); window.scrollTo(0, 0); });
  for (const button of ctx.app.querySelectorAll("[data-fotos]")) {
    const camping = ctx.campings.find((item) => item.id === button.dataset.fotos);
    button.addEventListener("click", () => openLightbox(orderedPhotos(camping), 0, { title: `Foto’s van ${camping.name}` }));
    // A first photo that does not load is skipped on the next render.
    button.querySelector("img").addEventListener("error", (event) => { failedPhotos.add(event.target.getAttribute("src")); ctx.render(); }, { once: true });
  }
  for (const button of ctx.app.querySelectorAll("[data-check]")) {
    button.addEventListener("click", () => {
      const camping = button.dataset.check;
      const value = { ...checks[camping], [button.dataset.key]: button.dataset.value === "true" };
      ctx.save((api) => api.putSetting({ key: checkKey(camping), value, by: ctx.me }));
    });
  }
  for (const button of ctx.app.querySelectorAll("[data-undo-check]")) {
    button.addEventListener("click", () => ctx.save((api) => api.putSetting({ key: checkKey(button.dataset.undoCheck), value: null, by: ctx.me })));
  }
  for (const button of ctx.app.querySelectorAll("[data-verdict]")) {
    button.addEventListener("click", () => {
      const kind = button.getAttribute("aria-pressed") === "true" ? null : button.dataset.kind;
      ctx.save((api) => api.putVerdict({ participant: ctx.me, camping: button.dataset.verdict, kind }));
    });
  }
}
