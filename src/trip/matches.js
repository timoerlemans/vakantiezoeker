// Match page: the matches with open questions, the way to the duels and "Eén stem" (#27).
import { FEATURES, assess, factValue } from "./catalogue.js";
import { chips, orderedPhotos, quickLine } from "./card.js";
import { escapeHtml as esc } from "./dom.js";
import { swipeProgress } from "./swipe.js";
import { checkKey, checksFrom, matches, singleVotes, verdictIndex } from "./verdicts.js";
import { currentDealbreakers } from "./wizard.js";

export const MIN_MATCHES_FOR_DUELS = 5;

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

function matchCard(ctx, camping, index, checks) {
  const photo = orderedPhotos(camping)[0];
  const questions = openQuestions(ctx, camping, checks);
  return `<article class="match">
    ${photo ? `<img src="${esc(photo.src)}" alt="${esc(photo.caption)}" loading="lazy" referrerpolicy="no-referrer">` : ""}
    <div class="match-tekst">
      <h2>${esc(camping.name)}</h2>
      <p class="waar">${esc(camping.region)} · ${esc(camping.country)}</p>
      <p class="wie-vindt">${whoThinksWhat(ctx, index.get(camping.id))}</p>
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

function duelsBlock(ctx, count) {
  const progress = swipeProgress(ctx);
  const doneSwiping = progress.open.length === 0;
  const reason = !doneSwiping
    ? `Kan zodra je klaar bent met swipen (nog ${progress.open.length}).`
    : count < MIN_MATCHES_FOR_DUELS
      ? `Kan vanaf ${MIN_MATCHES_FOR_DUELS} matches; nu ${count}.`
      : "De duels komen in de volgende stap.";
  return `<div class="paneel duels-blok">
    <button class="knop" type="button" disabled>Naar de duels</button>
    <p class="sub klein">${esc(reason)}</p>
    ${doneSwiping ? "" : `<button class="knop licht" type="button" id="verder-swipen">Verder met swipen</button>`}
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
  const found = matches(ctx.campings, rules, ctx.state.verdicts, checks);
  const single = singleVotes(ctx.campings, rules, ctx.state.verdicts, checks);
  const dropped = ctx.campings.filter((camping) => assess(camping, rules).keep && !assess(camping, rules, checks[camping.id]).keep);

  ctx.app.innerHTML = `<div class="swipe-kop"><button class="link" type="button" id="naar-start">‹ terug</button><span></span></div>
    <h1>${found.length ? `${found.length} ${found.length === 1 ? "match" : "matches"}` : "Nog geen matches"}</h1>
    <p class="sub">${found.length ? "Campings die minstens twee van jullie leuk vinden, met de meeste ♥ bovenaan." : "Een match is een camping die minstens twee van jullie leuk vinden."}</p>
    ${found.map((camping) => matchCard(ctx, camping, index, checks)).join("")}
    ${duelsBlock(ctx, found.length)}
    ${single.length ? `<section class="een-stem"><h2>Eén stem</h2>
      <p class="sub klein">Campings die precies één van jullie leuk vindt. Je kunt je oordeel hier nog omzetten.</p>
      <ul>${single.map((camping) => singleVoteRow(ctx, camping, index)).join("")}</ul></section>` : ""}
    ${dropped.length ? `<section class="een-stem"><h2>Afgevallen na nakijken</h2><ul>${dropped.map((camping) => droppedRow(ctx, camping, checks)).join("")}</ul></section>` : ""}`;

  ctx.app.querySelector("#naar-start").addEventListener("click", () => { ctx.view = null; ctx.render(); });
  ctx.app.querySelector("#verder-swipen")?.addEventListener("click", () => { ctx.view = "swipe"; ctx.render(); window.scrollTo(0, 0); });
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
