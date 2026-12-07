// PROTOTYPE, wegwerpcode. Geen tests, geen opslag. Zie swipe.html.
import { averageReview } from "../facets.mjs";

const VARIANTS = {
  A: "Stapel: Tinder, inzien na je oordeel",
  B: "Fotoverhaal: stories, tippen met notitie",
  C: "Een dag hier: lang verhaal, inzien én tippen",
};

// Proefzinnen uit het sfeeronderzoek (#23); de rest maakt een sjabloon.
const HAND = {
  "capfun-wondermolen": "Druk bosresort voor gezinnen, met binnenbad, glijbanen en veel animatie; niet de plek voor rust.",
  "rcn-de-schotsman": "Groot kustpark, 3 km van het strand, met binnen- en buitenbad en glijbanen; solide maar geen uitblinker.",
  "auf-kengert": "Middelgrote boscamping in Luxemburg met buitenbad en binnenspeeltuin; geen binnenzwembad voor een regenachtige dag.",
  "sudsee-camp": "Zeer groot bosterrein met zwemmeer en overdekt zwemparadijs (apart betalen); geen Nederlandse animatie.",
  "l-escapade": "Kleine camping aan het water in Normandië, met overdekt bad, glijbanen en kidsclub; zwembroek verplicht.",
};

const campings = await (await fetch("../../campings.json")).json();
const fact = (c, k) => c.facts?.[k]?.value;

function vibe(c) {
  if (HAND[c.id]) return { text: HAND[c.id], hand: true };
  const n = fact(c, "pitchCount");
  const size = n == null ? "" : n < 150 ? "Kleine " : n < 400 ? "Middelgrote " : n < 900 ? "Grote " : "Zeer grote ";
  const land = fact(c, "landscape") ?? [];
  const kind = land.includes("kust") ? "kustcamping" : land.includes("bos") ? "boscamping" : land.includes("meer") ? "camping aan een meer" : land.includes("rivier") ? "camping aan de rivier" : "camping";
  const extras = [fact(c, "indoorPool") && "binnenbad", fact(c, "slides") && "glijbanen", fact(c, "kidsClub") && "kidsclub"].filter(Boolean);
  const tail = extras.length ? ` met ${extras.slice(0, -1).join(", ")}${extras.length > 1 ? " en " : ""}${extras.at(-1)}` : "";
  const text = `${size}${size ? kind : kind[0].toUpperCase() + kind.slice(1)} in ${c.country}${tail}.`;
  return { text, hand: false };
}

function keyFacts(c) {
  const min = fact(c, "driveMinutes");
  const drive = min == null ? "rijtijd ?" : `${Math.floor(min / 60)}u${String(min % 60).padStart(2, "0")} rijden`;
  const tp = fact(c, "heatedToddlerPool");
  const toddler = tp === true ? "verwarmd peuterbad" : tp === false ? "geen warm peuterbad" : "peuterbad ?";
  const prices = Object.values(c.priceQuotes ?? {}).map((q) => q.amountEUR).filter(Number.isFinite);
  const price = prices.length ? `€${Math.min(...prices)} p/w` : "prijs ?";
  return [
    { label: drive, ok: min != null && min <= 480, unknown: min == null },
    { label: toddler, ok: tp === true, unknown: tp == null },
    { label: price, ok: prices.length > 0, unknown: !prices.length },
  ];
}

const orderedPhotos = (c) => {
  const rank = { zwemmen: 0, accommodatie: 1, park: 2, omgeving: 3 };
  return [...(c.photos ?? [])].sort((a, b) => (rank[a.category] ?? 9) - (rank[b.category] ?? 9));
};

// ---- staat: twee deelnemers, alles in het geheugen ----
const state = {
  me: "jij",
  people: { jij: { verdicts: {}, tips: {} }, partner: { verdicts: {}, tips: {} } },
  photo: 0,
};
// Partner heeft alvast wat gedaan, zodat matches en tips te zien zijn.
campings.slice(0, 24).forEach((c, i) => (state.people.partner.verdicts[c.id] = i % 3 === 0 ? "nope" : "like"));
state.people.partner.tips[campings[7].id] = "Kijk die glijbanen! En maar 2 uur rijden.";
state.people.partner.tips[campings[30].id] = "Lijkt me heerlijk rustig, wat vind jij?";

const other = () => (state.me === "jij" ? "partner" : "jij");
const mine = () => state.people[state.me];
const theirs = () => state.people[other()];
const who = (p) => (p === "jij" ? "Jij" : "Partner");

function stack() {
  const open = campings.filter((c) => !mine().verdicts[c.id]);
  const tipped = open.filter((c) => theirs().tips[c.id]);
  return [...tipped, ...open.filter((c) => !theirs().tips[c.id])];
}

function decide(c, verdict) {
  mine().verdicts[c.id] = verdict;
  state.photo = 0;
  const theirVerdict = theirs().verdicts[c.id];
  render();
  return theirVerdict;
}

function tip(c, note) {
  mine().tips[c.id] = note || "Kijk deze eens!";
  renderState();
}

// ---- varianten ----
const app = document.getElementById("app");
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const chips = (c) => keyFacts(c).map((f) => `<span class="chip ${f.unknown ? "unk" : f.ok ? "ok" : "bad"}">${esc(f.label)}</span>`).join("");
const vibeLine = (c) => { const v = vibe(c); return `<p class="vibe">${esc(v.text)}${v.hand ? "" : ' <small title="Sjabloonzin, nog niet nagelopen">(concept)</small>'}</p>`; };
const tipBanner = (c) => theirs().tips[c.id] ? `<div class="tip">💌 Tip van ${who(other()).toLowerCase()}: “${esc(theirs().tips[c.id])}”</div>` : "";
const isNew = (c) => campings.indexOf(c) >= campings.length - 3 ? '<span class="new">nieuw</span>' : "";

function toast(text, kind = "") {
  const t = h(`<div class="toast ${kind}">${esc(text)}</div>`);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

function reveal(c, verdict) {
  const t = decide(c, verdict);
  if (verdict === "like" && t === "like") toast(`Match! ${who(other())} vindt ${c.name} ook leuk`, "match");
  else if (t) toast(`${who(other())}: ${t === "like" ? "♥ leuk" : t === "nope" ? "✕ niet" : "? twijfel"}`);
  else toast(`${who(other())} heeft deze nog niet gezien`);
}

function done() {
  app.replaceChildren(h(`<section class="done"><h2>Stapel leeg</h2><p>Je hebt alle ${campings.length} campings beoordeeld. Wissel rechtsonder van deelnemer of kijk in de staat.</p></section>`));
}

// A: Tinder-stapel. Volle foto, tik links/rechts voor andere foto, sleep of knoppen.
function variantA(c) {
  const photos = orderedPhotos(c);
  const p = photos[state.photo % photos.length];
  const card = h(`
    <section class="a-card" style="background-image:url('${esc(p?.src)}')">
      <div class="a-bars">${photos.map((_, i) => `<i class="${i === state.photo % photos.length ? "on" : ""}"></i>`).join("")}</div>
      ${tipBanner(c)}
      <div class="a-tap left"></div><div class="a-tap right"></div>
      <div class="a-info">
        <small class="caption">${esc(p?.caption)}</small>
        <h2>${esc(c.name)} ${isNew(c)}</h2>
        <p class="where">${esc(c.region)} · ${esc(c.country)}</p>
        ${vibeLine(c)}
        <div class="chips">${chips(c)}</div>
      </div>
      <div class="stamp like">LEUK</div><div class="stamp nope">NEE</div>
    </section>`);
  const actions = h(`<div class="a-actions"><button class="nope" aria-label="Niet">✕</button><button class="like" aria-label="Leuk">♥</button></div>`);
  card.querySelector(".left").onclick = () => { state.photo = (state.photo - 1 + photos.length) % photos.length; render(); };
  card.querySelector(".right").onclick = () => { state.photo = (state.photo + 1) % photos.length; render(); };
  actions.querySelector(".nope").onclick = () => reveal(c, "nope");
  actions.querySelector(".like").onclick = () => reveal(c, "like");
  // slepen
  let x0 = null;
  card.addEventListener("pointerdown", (e) => { x0 = e.clientX; card.setPointerCapture(e.pointerId); });
  card.addEventListener("pointermove", (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
    card.classList.toggle("going-like", dx > 60);
    card.classList.toggle("going-nope", dx < -60);
  });
  card.addEventListener("pointerup", (e) => {
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 100) reveal(c, dx > 0 ? "like" : "nope");
    else { card.style.transform = ""; card.className = "a-card"; }
  });
  return [card, actions];
}

// B: fotoverhaal. Foto's per categorie als stories, daarna een oordeelscherm met tip.
let storyTimer;
function variantB(c) {
  const photos = orderedPhotos(c).slice(0, 8);
  clearTimeout(storyTimer);
  if (state.photo >= photos.length) {
    const sheet = h(`
      <section class="b-sheet">
        ${tipBanner(c)}
        <img src="${esc(photos[0]?.src)}" alt="">
        <h2>${esc(c.name)} ${isNew(c)}</h2>
        <p class="where">${esc(c.region)}</p>
        ${vibeLine(c)}
        <div class="chips">${chips(c)}</div>
        <div class="b-verdict">
          <button data-v="nope">✕ Nee</button><button data-v="twijfel">? Twijfel</button><button data-v="like">♥ Ja</button>
        </div>
        <details class="b-tip"><summary>💌 Tip aan ${who(other()).toLowerCase()}</summary>
          <textarea rows="2" placeholder="Waarom moet de ander deze zien?"></textarea>
          <button class="send">Verstuur tip</button>
        </details>
        <button class="again">↺ Bekijk foto's opnieuw</button>
      </section>`);
    sheet.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { const t = decide(c, b.dataset.v); if (t) toast(`${who(other())} had al gekozen`); }));
    sheet.querySelector(".send").onclick = () => { tip(c, sheet.querySelector("textarea").value); toast("Tip verstuurd; staat bovenaan bij de ander"); };
    sheet.querySelector(".again").onclick = () => { state.photo = 0; render(); };
    return [sheet];
  }
  const p = photos[state.photo];
  const story = h(`
    <section class="b-story" style="background-image:url('${esc(p.src)}')">
      <div class="a-bars">${photos.map((_, i) => `<i class="${i < state.photo ? "seen" : i === state.photo ? "on" : ""}"></i>`).join("")}</div>
      <header><strong>${esc(c.name)}</strong><span>${esc(p.category)}</span></header>
      ${state.photo === 0 ? tipBanner(c) : ""}
      <p class="b-caption">${esc(p.caption)}</p>
      <div class="a-tap left"></div><div class="a-tap right"></div>
      <button class="skip">Naar oordeel ›</button>
    </section>`);
  const go = (d) => { state.photo = Math.max(0, state.photo + d); render(); };
  story.querySelector(".left").onclick = () => go(-1);
  story.querySelector(".right").onclick = () => go(1);
  story.querySelector(".skip").onclick = () => { state.photo = photos.length; render(); };
  storyTimer = setTimeout(() => go(1), 3500);
  return [story];
}

// C: een dag hier. Lang verhaal per camping, oordeel van de ander verborgen tot je kiest.
function variantC(c) {
  const photos = orderedPhotos(c);
  const by = (cat) => photos.filter((p) => p.category === cat).slice(0, 3);
  const score = averageReview(c.reviews);
  const pool = fact(c, "indoorPool") ? "Regen? Het binnenbad is open." : fact(c, "pool") ? "Het buitenbad; bij regen zoek je iets anders." : "Geen zwembad bekend.";
  const kids = [fact(c, "slides") && "glijbanen", fact(c, "toddlerWaterPark") && "waterspeelplek voor de kleine", fact(c, "kidsClub") && "miniclub"].filter(Boolean).join(", ") || "Niets bekend over kinderactiviteiten.";
  const evening = ([fact(c, "restaurant") && "restaurant op het terrein", fact(c, "supermarket") && "winkel voor ontbijt"].filter(Boolean).join(", ") || "") + (fact(c, "restaurant") || fact(c, "supermarket") ? "." : "") || "Restaurant en winkel onbekend";
  const temp = fact(c, "augMaxTempC");
  const mosaic = (cat, title, text) => `
    <div class="c-moment"><h3>${title}</h3><p>${esc(text)}</p>
      <div class="c-mosaic">${by(cat).map((p) => `<figure><img src="${esc(p.src)}" alt=""><figcaption>${esc(p.caption)}</figcaption></figure>`).join("")}</div></div>`;
  const theirV = theirs().verdicts[c.id];
  const myV = mine().verdicts[c.id];
  const el = h(`
    <article class="c-story">
      ${tipBanner(c)}
      <img class="hero" src="${esc(photos[0]?.src)}" alt="">
      <h2>${esc(c.name)} ${isNew(c)}</h2>
      <p class="where">${esc(c.region)} · ${score ? `★ ${String(score).replace(".", ",")}` : "geen score"}${temp ? ` · ${Math.round(temp)}° in aug` : ""}</p>
      ${vibeLine(c)}
      <div class="chips">${chips(c)}</div>
      ${mosaic("zwemmen", "☀️ Ochtend: zwemmen", pool)}
      ${mosaic("park", "🛝 Middag: de kinderen", kids)}
      ${mosaic("accommodatie", "🛏️ Avond: je huisje", `${fact(c, "bedrooms") ?? "?"} slaapkamers. ${evening}`)}
      ${mosaic("omgeving", "🚗 Omgeving", c.notes ?? "")}
    </article>`);
  const bar = h(`
    <div class="c-bar">
      <button class="partner" ${myV ? "" : "disabled"}>${myV ? `${who(other())}: ${theirV === "like" ? "♥" : theirV === "nope" ? "✕" : theirV === "twijfel" ? "?" : "nog niet"}` : `🔒 ${who(other())}`}</button>
      <button data-v="nope">✕</button><button data-v="like">♥</button>
      <button class="tipbtn">💌</button>
    </div>`);
  bar.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { reveal(c, b.dataset.v); window.scrollTo(0, 0); }));
  bar.querySelector(".tipbtn").onclick = () => { const n = prompt(`Tip aan ${who(other()).toLowerCase()}: waarom deze?`); if (n !== null) { tip(c, n); toast("Tip verstuurd"); } };
  return [el, bar];
}

// ---- render ----
const variant = () => (VARIANTS[new URLSearchParams(location.search).get("variant")] ? new URLSearchParams(location.search).get("variant") : "A");

function render() {
  const c = stack()[0];
  app.dataset.variant = variant();
  if (!c) done();
  else app.replaceChildren(...{ A: variantA, B: variantB, C: variantC }[variant()](c));
  renderState();
  renderSwitcher();
}

function renderState() {
  const names = (ids) => ids.map((id) => campings.find((c) => c.id === id)?.name).map(esc).join(", ") || "–";
  const likes = (p) => Object.keys(state.people[p].verdicts).filter((id) => state.people[p].verdicts[id] === "like");
  const both = likes("jij").filter((id) => likes("partner").includes(id));
  const discuss = [...likes("jij"), ...likes("partner")].filter((id) => !both.includes(id) && state.people.jij.verdicts[id] && state.people.partner.verdicts[id]);
  document.getElementById("state").innerHTML = `
    <details><summary>Staat (prototype)</summary>
      <p><b>Ik ben:</b> ${who(state.me)} · stapel ${stack().length}</p>
      <p><b>Jij:</b> ${likes("jij").length} ♥, ${Object.keys(state.people.jij.verdicts).length} beoordeeld, tips: ${names(Object.keys(state.people.jij.tips))}</p>
      <p><b>Partner:</b> ${likes("partner").length} ♥, ${Object.keys(state.people.partner.verdicts).length} beoordeeld, tips: ${names(Object.keys(state.people.partner.tips))}</p>
      <p><b>Matches (${both.length}):</b> ${names(both)}</p>
      <p><b>Bespreken (${new Set(discuss).size}):</b> ${names([...new Set(discuss)])}</p>
    </details>`;
}

function setVariant(key) {
  const url = new URL(location.href);
  url.searchParams.set("variant", key);
  history.replaceState(null, "", url);
  state.photo = 0;
  render();
}

function renderSwitcher() {
  const keys = Object.keys(VARIANTS);
  const i = keys.indexOf(variant());
  const nav = document.getElementById("switcher");
  nav.innerHTML = `<button class="prev">‹</button><span>${variant()} · ${VARIANTS[variant()]}</span><button class="next">›</button><button class="me">Wissel: ben nu ${who(other())}</button>`;
  nav.querySelector(".prev").onclick = () => setVariant(keys[(i - 1 + keys.length) % keys.length]);
  nav.querySelector(".next").onclick = () => setVariant(keys[(i + 1) % keys.length]);
  nav.querySelector(".me").onclick = () => { state.me = other(); state.photo = 0; render(); toast(`Je bent nu ${who(state.me).toLowerCase()}`); };
}

document.addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea, [contenteditable]")) return;
  const keys = Object.keys(VARIANTS), i = keys.indexOf(variant());
  if (e.key === "ArrowLeft") setVariant(keys[(i - 1 + keys.length) % keys.length]);
  if (e.key === "ArrowRight") setVariant(keys[(i + 1) % keys.length]);
});

render();
