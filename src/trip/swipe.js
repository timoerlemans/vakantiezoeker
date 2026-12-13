// Swipe screen: one camping at a time, ✕ or ♥, then you see what the others thought (#25, #27).
import { assess, factValue } from "./catalogue.js";
import { CATEGORY_LABELS, PHOTO_ORDER, chips, orderedPhotos, quickLine } from "./card.js";
import { escapeHtml as esc } from "./dom.js";
import { failedPhotos, openLightbox } from "../lightbox.js";
import { MATCH_LIKES, checksFrom, likeCount, swipeStack, verdictIndex } from "./verdicts.js";
import { currentDealbreakers } from "./wizard.js";

const AMENITIES = [
  ["indoorPool", "Binnenbad"],
  ["slides", "Glijbanen"],
  ["mobileHome3Bedrooms", "3 slaapkamers"],
  ["airConditioning", "Airco"],
  ["restaurant", "Restaurant"],
  ["supermarket", "Winkel"],
  ["kidsClub", "Kidsclub"],
];
const PHOTO_SWIPE = 40;

// The photos of a camping in card order, without links that failed to load in this browser.
const workingPhotos = (camping) => orderedPhotos(camping).filter((photo) => !failedPhotos.has(photo.src));

// Verdicts not yet confirmed by the server, shown right away so swiping feels instant.
const pending = new Map();
let photoIndex = 0;
let shownCamping = null;
let dragging = false;
let renderDeferred = false;
let last = null; // { camping, kind } of the previous swipe, for the reveal bar and undo.

// Server verdicts with the pending ones of this phone on top.
function currentVerdicts(ctx) {
  const merged = ctx.state.verdicts.filter((verdict) => !(verdict.participant === ctx.me && pending.has(verdict.camping)));
  for (const [camping, kind] of pending) if (kind) merged.push({ participant: ctx.me, camping, kind });
  return merged;
}

// Starts my swiping over: removes all my verdicts in this trip, the others' stay.
export function resetMySwipes(ctx) {
  const mine = ctx.state.verdicts.filter((verdict) => verdict.participant === ctx.me).map((verdict) => verdict.camping);
  pending.clear();
  last = null;
  shownCamping = null;
  return ctx.save(async (api) => {
    for (const camping of mine) await api.putVerdict({ participant: ctx.me, camping, kind: null });
  });
}

export function swipeProgress(ctx, participant = ctx.me) {
  const dealbreakers = currentDealbreakers(ctx.state);
  if (!dealbreakers) return null;
  const { all, open } = swipeStack(ctx.campings, dealbreakers, participant === ctx.me ? currentVerdicts(ctx) : ctx.state.verdicts, participant, checksFrom(ctx.state.settings));
  return { all, total: all.length, done: all.length - open.length, open };
}

const mark = (value) => (value === true ? "✓" : value === false ? "✕" : "?");

function details(camping) {
  const photos = workingPhotos(camping);
  const groups = PHOTO_ORDER.map((category) => ({ category, photos: photos.filter((photo) => photo.category === category) })).filter((group) => group.photos.length);
  return `<section class="details">
    <ul class="voorzieningen">${AMENITIES.map(([fact, label]) => {
      const value = factValue(camping, fact);
      return `<li class="v-${value === true ? "ja" : value === false ? "nee" : "onbekend"}"><span aria-hidden="true">${mark(value)}</span><span class="sr">${value === true ? "wel" : value === false ? "geen" : "onbekend:"}</span> ${esc(label)}</li>`;
    }).join("")}</ul>
    ${groups.map((group) => `<h3>${esc(CATEGORY_LABELS[group.category])}</h3>
      <div class="mozaiek">${group.photos.map((photo) => `<figure><button class="foto-knop" type="button" data-foto="${esc(photo.src)}" aria-label="${esc(`Foto groot bekijken: ${photo.caption}`)}"><img src="${esc(photo.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button><figcaption>${esc(photo.caption)}</figcaption></figure>`).join("")}</div>`).join("")}
    ${camping.bookingUrl ? `<p><a href="${esc(camping.bookingUrl)}" target="_blank" rel="noopener noreferrer">Website van de camping</a></p>` : ""}
  </section>`;
}

const verdictLabel = (kind) => (kind === "like" ? "♥" : kind === "nope" ? "✕" : "nog niet");

function revealBar(ctx) {
  if (!last) return "";
  const camping = ctx.campings.find((item) => item.id === last.camping);
  const byParticipant = verdictIndex(currentVerdicts(ctx)).get(last.camping);
  const others = ctx.state.participants.filter((participant) => participant.id !== ctx.me);
  const isMatch = last.kind === "like" && likeCount(byParticipant) >= MATCH_LIKES;
  return `<div class="onthulling ${isMatch ? "match" : last.kind === "like" ? "was-leuk" : "was-nee"}" role="status">
    <span><strong>${isMatch ? "Match!" : last.kind === "like" ? "♥ Leuk" : "✕ Niet leuk"}</strong> ${esc(camping?.name)}<br><small>${others.map((participant) => `${esc(participant.name)} ${verdictLabel(byParticipant?.get(participant.id))}`).join(" · ")}</small></span>
    <button class="link" type="button" id="ongedaan">ongedaan maken</button>
  </div>`;
}

const FLY_MS = 280;
let flying = false;
let entering = false;

// ✕ or ♥: the card flies out to that side first, so you see that the next camping is a new one.
function judge(ctx, camping, kind) {
  const card = kind && ctx.app.querySelector("#kaart");
  if (flying) return;
  if (card && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    flying = true;
    card.classList.add(kind === "like" ? "naar-leuk" : "naar-nee", kind === "like" ? "weg-leuk" : "weg-nee");
    setTimeout(() => { flying = false; record(ctx, camping, kind); }, FLY_MS);
    return;
  }
  record(ctx, camping, kind);
}

function record(ctx, camping, kind) {
  renderDeferred = false;
  entering = Boolean(kind);
  pending.set(camping, kind);
  last = kind ? { camping, kind } : null;
  photoIndex = 0;
  ctx.render();
  ctx.save((api) => api.putVerdict({ participant: ctx.me, camping, kind })).then((saved) => {
    if (saved && pending.get(camping) === kind) pending.delete(camping);
    ctx.render();
  });
}

function renderDone(ctx, progress) {
  const index = verdictIndex(currentVerdicts(ctx));
  const likes = progress.all.filter((camping) => index.get(camping.id)?.get(ctx.me) === "like").length;
  ctx.app.innerHTML = `${revealBar(ctx)}<h1>Klaar met swipen</h1>
    <p class="sub">Je hebt alle ${progress.total} campings beoordeeld en er ${likes} leuk gevonden. </p>
    <div class="knoppen kolom">
      <button class="knop" type="button" id="naar-matches">Naar de matches</button>
      <button class="knop licht" type="button" id="naar-start">Terug naar het begin</button>
    </div>`;
  ctx.app.querySelector("#naar-matches").addEventListener("click", () => { ctx.view = "matches"; last = null; ctx.render(); });
  ctx.app.querySelector("#naar-start").addEventListener("click", () => { ctx.view = null; last = null; ctx.render(); });
  bindUndo(ctx);
}

function bindUndo(ctx) {
  ctx.app.querySelector("#ongedaan")?.addEventListener("click", () => {
    shownCamping = last.camping;
    judge(ctx, last.camping, null);
  });
}

export function renderSwipe(ctx) {
  // Redrawing during a drag would drop the card from under the finger; draw once it ends.
  if (dragging) {
    renderDeferred = true;
    return;
  }
  const progress = swipeProgress(ctx);
  if (!progress) { ctx.view = null; return ctx.render(); }
  // After undo the undone camping comes back on top.
  const camping = progress.open.find((item) => item.id === shownCamping) ?? progress.open[0];
  if (!camping) return renderDone(ctx, progress);
  if (camping.id !== shownCamping) { shownCamping = camping.id; photoIndex = 0; }
  const photos = workingPhotos(camping);
  const photo = photos[photoIndex % Math.max(photos.length, 1)];
  const { questions } = assess(camping, currentDealbreakers(ctx.state), checksFrom(ctx.state.settings)[camping.id]);
  ctx.app.innerHTML = `${revealBar(ctx)}
    <div class="swipe-kop"><button class="link" type="button" id="naar-start">‹ terug</button><span>${progress.done + 1} van ${progress.total}</span></div>
    <section class="kaart${entering ? " binnen" : ""}" id="kaart">
      <div class="kaart-beeld">
      ${photo ? `<img class="kaart-foto" src="${esc(photo.src)}" alt="${esc(photo.caption)}" referrerpolicy="no-referrer" draggable="false">` : camping.photos?.length ? `<div class="kaart-foto leeg">Geen foto beschikbaar</div>` : ""}
      ${photo ? `<button class="vergroot" type="button" id="vergroot" aria-label="Foto groot bekijken">⤢</button>` : ""}
      ${photos.length > 1 ? `<div class="balkjes">${photos.map((_, index) => `<i class="${index === photoIndex % photos.length ? "aan" : ""}"></i>`).join("")}</div>` : ""}
      <div class="stempel leuk">LEUK</div><div class="stempel nee">NEE</div>
      </div>
      <div class="kaart-info">
        ${photo?.caption ? `<small class="bijschrift">${esc(photo.caption)}</small>` : ""}
        <h2>${esc(camping.name)}</h2>
        <p class="waar">${esc(camping.region)} · ${esc(camping.country)}</p>
        ${camping.mood ? `<p class="sfeer">${esc(camping.mood)}</p>` : ""}
        <div class="chips">${chips(camping, questions)}</div>
        <p class="snel">${esc(quickLine(camping))}</p>
      </div>
    </section>
    <div class="oordeel">
      <button class="nee" type="button" aria-label="Niet leuk" id="nee">✕</button>
      <button class="leuk" type="button" aria-label="Leuk" id="leuk">♥</button>
    </div>
    <p class="meer">Veeg opzij voor meer foto's · kies met ✕ of ♥ · scroll voor voorzieningen</p>
    ${details(camping)}`;

  entering = false;
  // The next photo of this camping and the first photo of the next camping load ahead.
  if (photos.length > 1) Object.assign(new Image(), { referrerPolicy: "no-referrer", src: photos[(photoIndex + 1) % photos.length].src });
  const next = progress.open.find((item) => item.id !== camping.id);
  const nextPhoto = next && workingPhotos(next)[0];
  if (nextPhoto) Object.assign(new Image(), { referrerPolicy: "no-referrer", src: nextPhoto.src });

  ctx.app.querySelector("#naar-start").addEventListener("click", () => { ctx.view = null; last = null; ctx.render(); window.scrollTo(0, 0); });
  ctx.app.querySelector("#nee").addEventListener("click", () => judge(ctx, camping.id, "nope"));
  ctx.app.querySelector("#leuk").addEventListener("click", () => judge(ctx, camping.id, "like"));
  // A photo that does not load drops out of the series; the next one takes its place.
  ctx.app.querySelector("img.kaart-foto")?.addEventListener("error", () => {
    failedPhotos.add(photo.src);
    if (!dragging) ctx.render();
  });
  const enlarge = (src) => openLightbox(workingPhotos(camping), Math.max(0, workingPhotos(camping).findIndex((item) => item.src === src)), { title: `Foto’s van ${camping.name}` });
  ctx.app.querySelector("#vergroot")?.addEventListener("click", () => enlarge(photo.src));
  for (const tile of ctx.app.querySelectorAll(".foto-knop")) {
    tile.addEventListener("click", () => enlarge(tile.dataset.foto));
    tile.querySelector("img").addEventListener("error", () => { failedPhotos.add(tile.dataset.foto); tile.closest("figure").remove(); });
  }
  bindUndo(ctx);
  bindDrag(ctx, camping, photos.length);
}

// Swiping sideways over the card flips through the photos; a tap on the left or right half too.
// A verdict is only given with ✕ or ♥, so flipping photos never judges a camping by accident.
function bindDrag(ctx, camping, photoCount) {
  const card = ctx.app.querySelector("#kaart");
  const image = () => card.querySelector(".kaart-foto");
  let start = null;
  const show = (step) => {
    photoIndex = (photoIndex + step + photoCount) % photoCount;
    ctx.render();
  };
  card.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".vergroot")) return;
    start = { x: event.clientX, y: event.clientY, onPhoto: Boolean(event.target.closest(".kaart-beeld")) };
    dragging = true;
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener("pointermove", (event) => {
    if (!start || photoCount < 2) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > Math.abs(event.clientY - start.y) && image()) image().style.transform = `translateX(${dx * 0.6}px)`;
  });
  const end = (event) => {
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const tapOnPhoto = start.onPhoto;
    start = null;
    dragging = false;
    if (image()) image().style.transform = "";
    if (event.type === "pointerup" && photoCount > 1) {
      if (Math.abs(dx) > PHOTO_SWIPE && Math.abs(dx) > Math.abs(dy)) return show(dx < 0 ? 1 : -1);
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && tapOnPhoto) {
        const { left, width } = card.getBoundingClientRect();
        return show(event.clientX - left < width / 2 ? -1 : 1);
      }
    }
    if (renderDeferred) {
      renderDeferred = false;
      ctx.render();
    }
  };
  card.addEventListener("pointerup", end);
  card.addEventListener("pointercancel", end);
}

// Arrow keys on a computer: ← is ✕, → is ♥.
export function bindSwipeKeys(ctx) {
  addEventListener("keydown", (event) => {
    if (ctx.view !== "swipe" || event.target.closest?.("input, textarea, dialog") || !shownCamping) return;
    if (event.key === "ArrowLeft") ctx.app.querySelector("#nee")?.click();
    if (event.key === "ArrowRight") ctx.app.querySelector("#leuk")?.click();
  });
}
