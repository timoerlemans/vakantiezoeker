// Duel screen per participant: "Waar ga je liever heen?", then your top 3 with −/+ (#26).
import { driveMinutes, factValue, formatDuration, formatEuro, price } from "./catalogue.js";
import { orderedPhotos } from "./card.js";
import { averageReview, reviewSources } from "../facets.js";
import { escapeHtml as esc } from "./dom.js";
import {
  CRITERIA, KIDS_FACTS, STAY_FACTS, averageWeights, duelKey, duelState, level, nudge, profiles, ranking, recordOf, reviewCount, together,
} from "./duels.js";
import { swipeProgress } from "./swipe.js";
import { checksFrom, matches } from "./verdicts.js";
import { currentDealbreakers } from "./wizard.js";

export const MIN_MATCHES_FOR_DUELS = 5;
const GOAL = 10;
const LABEL = Object.fromEntries(CRITERIA.map(({ key, label }) => [key, label]));
const WHY = { swimming: "zwemmen", drive: "rijtijd", price: "prijs", reviews: "reviews", kids: "kinderen", stay: "verblijf", weather: "weer" };
const ROWS = [["reviews", "Reviews"], ["price", "Prijs"], ["drive", "Rijden"], ["swimming", "Zwemmen"], ["kids", "Kinderen"], ["stay", "Verblijf"], ["weather", "Augustus"]];

let pendingRecord = null; // my latest duel record while it is being saved
let tweaking = false;

const yesNo = (value) => (value === true ? "yes" : value === false ? "no" : "unk");
function swimItems(camping) {
  const fact = (key) => factValue(camping, key);
  const slideCount = fact("slideCount");
  return [
    { s: yesNo(fact("indoorPool")), t: "binnenbad" },
    { s: yesNo(fact("outdoorPool")), t: "buitenbad" },
    { s: yesNo(fact("heatedOutdoorPools")), t: "buitenbaden verwarmd" },
    slideCount ? { s: "yes", t: `${slideCount} glijbanen` } : { s: yesNo(fact("slides")), t: "glijbanen" },
    { s: yesNo(fact("heatedToddlerPool")), t: "peuterbad verwarmd" },
    { s: yesNo(fact("toddlerWaterPark")), t: "peuterwaterpark" },
    { s: yesNo(fact("lazyRiver")), t: "lazy river", optional: true },
  ];
}
function listed(camping, facts) {
  const yes = [];
  const no = [];
  for (const [key, label] of facts) {
    const value = factValue(camping, key);
    if (value === true) yes.push(label);
    else if (value === false) no.push(label);
  }
  return { yes, no };
}
const facts = (key) => (key === "kids" ? KIDS_FACTS : STAY_FACTS);
const muted = (text) => `<span class="m">${esc(text)}</span>`;

function rowValue(camping, key) {
  switch (key) {
    case "reviews": {
      const score = averageReview(camping.reviews);
      const count = reviewCount(camping);
      if (score === null) return muted("geen reviews");
      const perSource = reviewSources(camping.reviews).map((source) => `<span class="m bron">${esc(source)}</span>`).join("");
      return `${esc(String(score).replace(".", ","))} ${muted(`· ${count ? count.toLocaleString("nl-NL") : "?"} reviews`)}${perSource}`;
    }
    case "price": {
      const amount = price(camping);
      return amount === null ? muted("onbekend") : `${esc(formatEuro(amount))} ${muted("per week")}`;
    }
    case "drive": {
      const minutes = driveMinutes(camping);
      return minutes === null ? muted("onbekend") : esc(formatDuration(minutes));
    }
    case "swimming": {
      const items = swimItems(camping);
      const yes = items.filter((item) => item.s === "yes").map((item) => item.t);
      const no = items.filter((item) => item.s === "no" && !item.optional).map((item) => item.t);
      return [yes.length ? esc(yes.join(", ")) : "", no.length ? muted(`geen ${no.join(", ")}`) : ""].filter(Boolean).join("<br>") || muted("onbekend");
    }
    case "kids": case "stay": {
      const { yes, no } = listed(camping, facts(key));
      return [yes.length ? esc(yes.join(", ")) : "", no.length ? muted(`geen ${no.join(", ")}`) : ""].filter(Boolean).join("<br>") || muted("onbekend");
    }
    case "weather": {
      const temperature = factValue(camping, "augMaxTempC");
      return temperature === null ? muted("onbekend") : `${Math.round(temperature)}° ${muted("max. gemiddeld")}`;
    }
    default: return "";
  }
}

// A short, concrete value for a motivation; for a weak point it names what is missing.
function short(camping, key, weak) {
  const few = (items, prefix = "") => (items.length ? prefix + items.slice(0, 3).join(", ") : null);
  switch (key) {
    case "swimming": {
      const items = swimItems(camping).filter((item) => !item.optional);
      return weak ? few(items.filter((item) => item.s === "no").map((item) => item.t), "geen ") : few(items.filter((item) => item.s === "yes").map((item) => item.t));
    }
    case "kids": case "stay": { const { yes, no } = listed(camping, facts(key)); return weak ? few(no, "geen ") : few(yes); }
    case "reviews": { const score = averageReview(camping.reviews); return score === null ? null : `${String(score).replace(".", ",")} uit ${reviewCount(camping) || "?"} reviews`; }
    case "price": { const amount = price(camping); return amount === null ? "prijs onbekend" : `${formatEuro(amount)} per week`; }
    case "drive": { const minutes = driveMinutes(camping); return minutes === null ? null : `${formatDuration(minutes)} rijden`; }
    case "weather": { const temperature = factValue(camping, "augMaxTempC"); return temperature === null ? null : `${Math.round(temperature)}° in augustus`; }
    default: return null;
  }
}

// Why a camping ranks high: the two criteria adding most above the mean, and its weakest point.
export function motivation(camping, weights, data) {
  const parts = CRITERIA.map(({ key }) => ({ key, value: weights[key] * (data.filled[camping.id][key] - data.mean[key]) })).sort((a, b) => b.value - a.value);
  const say = ({ key, value }) => { const text = short(camping, key, value < 0); return `${WHY[key]}${text ? ` (${text})` : ""}`; };
  const strong = parts.filter((part) => part.value > 0.004).slice(0, 2);
  const weakest = parts.at(-1);
  return `${strong.length ? `Sterk in ${strong.map(say).join(" en ")}.` : "Overal ongeveer gemiddeld."}${weakest.value < -0.004 ? ` Minder: ${say(weakest)}.` : ""}`;
}

function summary(weights) {
  const sorted = Object.entries(weights).sort((a, b) => b[1] - a[1]);
  const heavy = sorted.filter(([, value]) => level(value) === "telt zwaar").map(([key]) => LABEL[key].toLowerCase());
  const light = sorted.filter(([, value]) => level(value) === "telt nauwelijks").map(([key]) => LABEL[key].toLowerCase());
  const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} en ${items.at(-1)}` : items[0]);
  const lightText = light.length ? ` ${list(light)[0].toUpperCase()}${list(light).slice(1)} ${light.length > 1 ? "tellen" : "telt"} nauwelijks.` : "";
  return `${heavy.length ? `Voor jou tellen vooral <strong>${esc(list(heavy))}</strong>.` : "Alles telt ongeveer even zwaar."}${esc(lightText)}`;
}

// The matches the duels run on, or null when the duels are not open yet for me.
export function duelSetup(ctx) {
  const rules = currentDealbreakers(ctx.state);
  if (!rules) return null;
  const found = matches(ctx.campings, rules, ctx.state.verdicts, checksFrom(ctx.state.settings));
  const open = swipeProgress(ctx).open.length;
  return { found, open, ready: open === 0 && found.length >= MIN_MATCHES_FOR_DUELS };
}

const recordFor = (ctx, participant) => (participant === ctx.me && pendingRecord ? pendingRecord : recordOf(ctx.state.settings, participant));

// The joint ranking of the matches once two or more participants approved their top 3.
export function jointRanking(ctx, found) {
  if (found.length < 2) return null;
  const data = profiles(found);
  const ready = ctx.state.participants.filter((participant) => recordFor(ctx, participant.id).finished);
  if (ready.length < 2) return null;
  const weights = ready.map((participant) => duelState(recordFor(ctx, participant.id), data).weights);
  return { data, ready, order: together(weights, data.filled, data.ids), weights: averageWeights(weights) };
}

export function duelStatus(ctx, participant, data) {
  const record = recordFor(ctx, participant);
  if (record.finished) return "klaar";
  const count = data ? duelState(record, data).count : record.duels.length;
  return count ? `${count} ${count === 1 ? "duel" : "duels"}` : "nog niet begonnen";
}

// Saves my whole record. Each write holds everything, so only the newest record is sent:
// one write at a time, and records that were overtaken while one was underway are skipped.
// Until the newest record is stored, the screen shows it instead of the server's.
let writing = false;
async function flush(ctx) {
  if (writing) return;
  writing = true;
  let sent = null;
  try {
    while (pendingRecord && pendingRecord !== sent) {
      const record = pendingRecord;
      sent = record;
      const saved = await ctx.save((api) => api.putSetting({ key: duelKey(ctx.me), value: pendingRecord ?? record, by: ctx.me }));
      if (!saved) break;
      if (pendingRecord === record) {
        pendingRecord = null;
        ctx.render();
      }
    }
  } finally {
    writing = false;
  }
}

function store(ctx, record) {
  pendingRecord = record;
  ctx.render();
  flush(ctx);
}

function duelHtml(ctx, state, byId) {
  const { a, b } = state.pair;
  const [left, right] = [byId[a], byId[b]];
  const raw = state.data.raw;
  const cell = (camping, other, key) => {
    const mine = raw[camping.id][key];
    const theirs = raw[other.id][key];
    const better = mine !== null && theirs !== null && mine - theirs > 0.08;
    return `<div class="duel-waarde${better ? " beter" : ""}">${rowValue(camping, key)}</div>`;
  };
  const photo = (camping) => {
    const first = orderedPhotos(camping)[0];
    return first ? `<img src="${esc(first.src)}" alt="${esc(first.caption ?? "")}" referrerpolicy="no-referrer">` : `<div class="duel-leeg"></div>`;
  };
  const after = Math.max(GOAL - state.count - 1, 1);
  return `<h1>Waar ga je liever heen?</h1>
    <p class="sub">${state.count < GOAL ? `Duel ${state.count + 1}, daarna nog ongeveer ${after}.` : "Bijna klaar."} De betere waarde is vet.</p>
    <div class="duel">
      ${photo(left)}${photo(right)}
      <h2>${esc(left.name)}<small>${esc(left.region)}</small></h2><h2>${esc(right.name)}<small>${esc(right.region)}</small></h2>
      ${ROWS.map(([key, label]) => `<div class="duel-label">${label}</div>${cell(left, right, key)}${cell(right, left, key)}`).join("")}
      <button class="knop" type="button" data-pick="${esc(a)}">Liever deze</button><button class="knop" type="button" data-pick="${esc(b)}">Liever deze</button>
    </div>
    <p class="midden"><button class="link" type="button" data-pick="">Maakt me niet uit</button></p>`;
}

function resultHtml(state, byId) {
  const top = ranking(state.weights, state.data.filled, state.data.ids).slice(0, 3);
  return `<h1>Jouw top 3</h1>
    <p class="sub">Na ${state.count} ${state.count === 1 ? "duel" : "duels"}${state.manual ? ", met je eigen bijstelling" : ""}.</p>
    <ol class="top3">${top.map(({ id }, i) => {
      const camping = byId[id];
      const first = orderedPhotos(camping)[0];
      return `<li>${first ? `<img src="${esc(first.src)}" alt="" referrerpolicy="no-referrer">` : `<span class="duel-leeg"></span>`}
        <span><strong>${i + 1}. ${esc(camping.name)}</strong><small>${esc(motivation(camping, state.weights, state.data))}</small></span></li>`;
    }).join("")}</ol>
    <p class="zin">${summary(state.weights)}</p>
    ${tweaking ? `<div class="bijstellen">${CRITERIA.map(({ key, label }) => `<div><span>${label}</span><em>${level(state.weights[key])}</em>
      <button class="knopje" type="button" data-nudge="${key}" data-factor="down" aria-label="${label} minder zwaar">−</button>
      <button class="knopje" type="button" data-nudge="${key}" data-factor="up" aria-label="${label} zwaarder">+</button></div>`).join("")}
      ${state.manual ? `<button class="link" type="button" id="afgeleid">Terug naar wat de duels zeggen</button>` : ""}</div>` : ""}
    <div class="knoppen kolom">
      <button class="knop" type="button" id="klopt">${state.finished ? "Terug naar de matches" : "Klopt"}</button>
      <button class="knop licht" type="button" id="bijstellen">${tweaking ? "Klaar met bijstellen" : "Bijstellen"}</button>
      <button class="knop licht" type="button" id="meer-duels">Nog een paar duels</button>
    </div>`;
}

export function renderDuels(ctx) {
  const setup = duelSetup(ctx);
  if (!setup?.ready) { ctx.view = "matches"; return ctx.render(); }
  const data = profiles(setup.found);
  const byId = Object.fromEntries(setup.found.map((camping) => [camping.id, camping]));
  const record = recordFor(ctx, ctx.me);
  const state = { ...duelState(record, data), data };
  const showDuel = !state.finished && !state.done;

  ctx.app.innerHTML = `<div class="swipe-kop"><button class="link" type="button" id="naar-matches">‹ matches</button><span></span></div>
    ${showDuel ? duelHtml(ctx, state, byId) : resultHtml(state, byId)}`;

  ctx.app.querySelector("#naar-matches").addEventListener("click", () => { tweaking = false; ctx.view = "matches"; ctx.render(); window.scrollTo(0, 0); });
  for (const button of ctx.app.querySelectorAll("[data-pick]")) {
    button.addEventListener("click", () => {
      const { a, b } = state.pair;
      store(ctx, { ...record, duels: [...record.duels, { a, b, winner: button.dataset.pick || null }].slice(-40), finished: false });
      window.scrollTo(0, 0);
    });
  }
  ctx.app.querySelector("#klopt")?.addEventListener("click", () => {
    tweaking = false;
    ctx.view = "matches";
    if (state.finished) ctx.render();
    else store(ctx, { ...record, finished: true });
    window.scrollTo(0, 0);
  });
  ctx.app.querySelector("#bijstellen")?.addEventListener("click", () => { tweaking = !tweaking; ctx.render(); });
  ctx.app.querySelector("#meer-duels")?.addEventListener("click", () => {
    tweaking = false;
    store(ctx, { ...record, extraFrom: state.count, finished: false });
  });
  ctx.app.querySelector("#afgeleid")?.addEventListener("click", () => store(ctx, { ...record, manual: null }));
  for (const button of ctx.app.querySelectorAll("[data-nudge]")) {
    button.addEventListener("click", () => {
      const factor = button.dataset.factor === "up" ? 1.6 : 1 / 1.6;
      store(ctx, { ...record, manual: nudge(state.weights, button.dataset.nudge, factor) });
    });
  }
}
