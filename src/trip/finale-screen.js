// Finale screen (#27): winner and reserve from the joint top 3, everyone's approval, then booking.
import { formatEuro } from "./catalogue.js";
import { orderedPhotos, quickLine } from "./card.js";
import { escapeHtml as esc } from "./dom.js";
import { duelSetup, jointRanking } from "./duel-screen.js";
import {
  BOOKED_KEY, PICK_KEY, approval, approvalKey, bookingLink, choose, finaleState, fullKey, parsePrice, priceKey, priceOf, wishKey,
} from "./finale.js";

const ROLE = { winner: "Winnaar", reserve: "Reserve" };
let priceError = null;

// Everything the finale needs, or null while there is no joint ranking yet.
export function finaleSetup(ctx) {
  const setup = duelSetup(ctx);
  const joint = setup && jointRanking(ctx, setup.found);
  if (!joint) return null;
  const byId = Object.fromEntries(ctx.campings.map((camping) => [camping.id, camping]));
  const order = joint.order.map(({ id }) => id);
  return { joint, order, byId, state: finaleState(order, ctx.state.settings, ctx.state.participants, byId) };
}

const bookedCamping = (ctx) => ctx.state.settings[BOOKED_KEY]?.value?.camping ?? null;

function photo(camping) {
  const first = orderedPhotos(camping)[0];
  return first ? `<img src="${esc(first.src)}" alt="${esc(first.caption)}" loading="lazy" referrerpolicy="no-referrer">` : "";
}

function link(url, text) {
  return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : "";
}

function priceBox(ctx, camping, state) {
  const checked = ctx.state.settings[priceKey(camping.id)];
  if (state.winnerPrice !== null) {
    return `<p class="prijs"><strong>${esc(formatEuro(state.winnerPrice))}</strong> per week${checked
      ? ` <small>· nagekeken door ${esc(ctx.nameOf(checked.by) ?? "iemand")}</small> <button class="link" type="button" id="prijs-wissen">wissen</button>`
      : ""}</p>`;
  }
  return `<form class="nakijken prijs-nakijken" id="prijs-form">
    <span>Prijs nakijken voor week 34${bookingLink(camping) ? ` (${link(bookingLink(camping), "website")})` : ""}</span>
    <span class="nakijk-knoppen">
      <label class="sr" for="prijs-veld">Prijs per week in euro</label>
      <input id="prijs-veld" inputmode="decimal" autocomplete="off" placeholder="€ per week">
      <button class="knopje" type="submit">Opslaan</button>
    </span>
    ${priceError ? `<small class="fout">${esc(priceError)}</small>` : ""}
  </form>`;
}

function candidateCard(ctx, setup, id) {
  const { state, byId } = setup;
  const camping = byId[id];
  const role = id === state.winner ? "winner" : id === state.reserve ? "reserve" : null;
  const place = setup.order.indexOf(id) + 1;
  const wishers = ctx.state.participants.filter((participant) => state.wishes[participant.id] === id).map((participant) => participant.name);
  const mine = state.wishes[ctx.me] === id;
  const amount = priceOf(camping, ctx.state.settings);
  const knownPrice = id === state.winner ? null : amount === null ? "prijs onbekend" : `${formatEuro(amount)} per week`;
  return `<article class="match finalist${role ? ` ${role}` : ""}">
    ${photo(camping)}
    <div class="match-tekst">
      <p class="rol">${role ? ROLE[role] : "Ook in de top 3"} · <span>samen ${place}e</span></p>
      <h2>${esc(camping.name)}</h2>
      <p class="waar">${esc(camping.region)} · ${esc(camping.country)}</p>
      <p class="snel">${esc(quickLine(camping))}${knownPrice ? ` · ${esc(knownPrice)}` : ""}</p>
      ${role === "winner" ? priceBox(ctx, camping, state) : ""}
      ${wishers.length ? `<p class="wens">Liever deze: <strong>${esc(wishers.join(", "))}</strong></p>` : ""}
      <div class="finale-knoppen">
        <button class="knopje${mine ? " gekozen" : ""}" type="button" aria-pressed="${mine}" data-wish="${esc(id)}">${mine ? "♥ liever deze" : "liever deze"}</button>
        ${role !== "winner" ? `<button class="knopje" type="button" data-role="winner" data-id="${esc(id)}">maak winnaar</button>` : ""}
        ${role !== "reserve" ? `<button class="knopje" type="button" data-role="reserve" data-id="${esc(id)}">maak reserve</button>` : ""}
        ${role === "winner" ? `<button class="knopje" type="button" id="vol">vol</button>` : ""}
      </div>
    </div>
  </article>`;
}

function approvalPanel(ctx, setup) {
  const { state, byId } = setup;
  const winner = byId[state.winner];
  const reserve = byId[state.reserve];
  const mine = state.approved.includes(ctx.me);
  const who = ctx.state.participants.map((participant) => `<span class="${state.approved.includes(participant.id) ? "like" : "open"}">${esc(participant.name)} ${state.approved.includes(participant.id) ? "✓" : "nog niet"}</span>`).join(" · ");
  const book = bookingLink(winner);
  return `<div class="paneel akkoord">
    <p class="klein">Akkoord met <strong>${esc(winner.name)}</strong>${reserve ? `, met <strong>${esc(reserve.name)}</strong> als reserve` : ""}${state.winnerPrice !== null ? `, voor ${esc(formatEuro(state.winnerPrice))} per week` : ""}?</p>
    <p class="wie-vindt">${who}</p>
    ${state.winnerPrice === null ? `<p class="sub klein">Akkoord kan zodra de prijs van de winnaar bekend is.</p>` : ""}
    <button class="knop${mine ? " licht" : ""}" type="button" id="akkoord"${state.winnerPrice === null ? " disabled" : ""}>${mine ? "Akkoord intrekken" : "Akkoord"}</button>
    ${state.everyoneApproved ? `<div class="boeken">
      <p class="klein">Iedereen is akkoord. Boek ${esc(winner.name)} en tik daarna op Geboekt.</p>
      ${book ? `<a class="knop" href="${esc(book)}" target="_blank" rel="noopener noreferrer">Boeken</a>` : `<p class="sub klein">Geen boekingslink bekend; zoek de camping zelf op.</p>`}
      <button class="knop licht" type="button" id="geboekt">Geboekt</button>
    </div>` : `<p class="sub klein">Wie winnaar, reserve of prijs verandert, zet alle akkoorden terug op nul.</p>`}
  </div>`;
}

function bookedHtml(ctx, campingId, byId) {
  const camping = byId[campingId];
  const by = ctx.nameOf(ctx.state.settings[BOOKED_KEY].by);
  return `<h1>Geboekt!</h1>
    <p class="sub">${by ? `${esc(by)} heeft` : "Jullie hebben"} ${esc(camping?.name ?? campingId)} geboekt. De reis is klaar en verandert niet meer.</p>
    ${camping ? `<article class="match finalist winner">${photo(camping)}<div class="match-tekst">
      <h2>${esc(camping.name)}</h2>
      <p class="waar">${esc(camping.region)} · ${esc(camping.country)}</p>
      <p class="snel">${esc(quickLine(camping))}</p>
      ${bookingLink(camping) ? `<p>${link(bookingLink(camping), "Website van de camping")}</p>` : ""}
    </div></article>` : ""}
    <button class="link" type="button" id="niet-geboekt">Toch niet geboekt</button>`;
}

export function renderFinale(ctx) {
  const byIdAll = () => Object.fromEntries(ctx.campings.map((camping) => [camping.id, camping]));
  const booked = bookedCamping(ctx);
  const back = `<div class="swipe-kop"><button class="link" type="button" id="naar-matches">‹ matches</button><span></span></div>`;
  if (booked) {
    ctx.app.innerHTML = back + bookedHtml(ctx, booked, byIdAll());
    bindBack(ctx);
    ctx.app.querySelector("#niet-geboekt").addEventListener("click", () => ctx.save((api) => api.putSetting({ key: BOOKED_KEY, value: null, by: ctx.me })));
    return;
  }
  const setup = finaleSetup(ctx);
  if (!setup?.state.winner) { ctx.view = "matches"; return ctx.render(); }
  const { state, byId } = setup;

  ctx.app.innerHTML = `${back}
    <h1>Finale</h1>
    <p class="sub">De top 3 van de samen-uitslag. Iedereen kan winnaar en reserve omzetten; geboekt wordt pas als iedereen akkoord is.</p>
    ${state.shown.map((id) => candidateCard(ctx, setup, id)).join("")}
    ${approvalPanel(ctx, setup)}
    ${state.full.length ? `<section class="een-stem"><h2>Vol</h2><ul>${state.full.map((id) => `<li><span>${esc(byId[id]?.name ?? id)}</span>
      <button class="link" type="button" data-unfull="${esc(id)}">terugzetten</button></li>`).join("")}</ul></section>` : ""}`;

  const put = (key, value) => ctx.save((api) => api.putSetting({ key, value, by: ctx.me }));
  bindBack(ctx);
  for (const button of ctx.app.querySelectorAll("[data-wish]")) {
    button.addEventListener("click", () => put(wishKey(ctx.me), button.getAttribute("aria-pressed") === "true" ? null : button.dataset.wish));
  }
  for (const button of ctx.app.querySelectorAll("[data-role]")) {
    button.addEventListener("click", () => { put(PICK_KEY, choose(state, button.dataset.role, button.dataset.id)); window.scrollTo(0, 0); });
  }
  for (const button of ctx.app.querySelectorAll("[data-unfull]")) {
    button.addEventListener("click", () => put(fullKey(button.dataset.unfull), null));
  }
  ctx.app.querySelector("#vol")?.addEventListener("click", () => {
    // Keep the reserve as the new winner, even if the stored pick still names the full camping.
    put(fullKey(state.winner), true);
    window.scrollTo(0, 0);
  });
  ctx.app.querySelector("#prijs-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const amount = parsePrice(ctx.app.querySelector("#prijs-veld").value);
    priceError = amount === null ? "Vul een bedrag in euro in, bijvoorbeeld 850." : null;
    if (amount === null) return ctx.render();
    put(priceKey(state.winner), amount);
  });
  ctx.app.querySelector("#prijs-wissen")?.addEventListener("click", () => put(priceKey(state.winner), null));
  ctx.app.querySelector("#akkoord")?.addEventListener("click", () => {
    put(approvalKey(ctx.me), state.approved.includes(ctx.me) ? null : approval(state));
  });
  ctx.app.querySelector("#geboekt")?.addEventListener("click", () => {
    put(BOOKED_KEY, { camping: state.winner });
    window.scrollTo(0, 0);
  });
}

function bindBack(ctx) {
  ctx.app.querySelector("#naar-matches").addEventListener("click", () => { priceError = null; ctx.view = "matches"; ctx.render(); window.scrollTo(0, 0); });
}
