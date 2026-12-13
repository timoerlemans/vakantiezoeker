// Swipe screen: one camping at a time, ✕ or ♥, then you see what the others thought (#25, #27).
import { averageReview } from "../facets.js";
import { assess, driveMinutes, factValue, formatDuration, formatEuro, price } from "./catalogue.js";
import { escapeHtml as esc } from "./dom.js";
import { MATCH_LIKES, likeCount, swipeStack, verdictIndex } from "./verdicts.js";
import { currentDealbreakers } from "./wizard.js";

const PHOTO_ORDER = ["zwemmen", "accommodatie", "park", "omgeving"];
const CATEGORY_LABELS = { zwemmen: "Zwemmen", accommodatie: "Accommodatie", park: "Park", omgeving: "Omgeving" };
const AMENITIES = [
  ["indoorPool", "Binnenbad"],
  ["slides", "Glijbanen"],
  ["mobileHome3Bedrooms", "3 slaapkamers"],
  ["airConditioning", "Airco"],
  ["restaurant", "Restaurant"],
  ["supermarket", "Winkel"],
  ["kidsClub", "Kidsclub"],
];
const DRAG_THRESHOLD = 100;

// Verdicts not yet confirmed by the server, shown right away so swiping feels instant.
const pending = new Map();
let photoIndex = 0;
let shownCamping = null;
let dragging = false;
let renderDeferred = false;
let last = null; // { camping, kind } of the previous swipe, for the reveal bar and undo.

const photoRank = (photo) => {
  const rank = PHOTO_ORDER.indexOf(photo.category);
  return rank === -1 ? PHOTO_ORDER.length : rank;
};

// Swimming photos first (#25), the original order within a category.
const orderedPhotos = (camping) => [...(camping.photos ?? [])]
  .map((photo, index) => ({ photo, index }))
  .sort((a, b) => photoRank(a.photo) - photoRank(b.photo) || a.index - b.index)
  .map(({ photo }) => photo);

// Server verdicts with the pending ones of this phone on top.
function currentVerdicts(ctx) {
  const merged = ctx.state.verdicts.filter((verdict) => !(verdict.participant === ctx.me && pending.has(verdict.camping)));
  for (const [camping, kind] of pending) if (kind) merged.push({ participant: ctx.me, camping, kind });
  return merged;
}

export function swipeProgress(ctx, participant = ctx.me) {
  const dealbreakers = currentDealbreakers(ctx.state);
  if (!dealbreakers) return null;
  const { all, open } = swipeStack(ctx.campings, dealbreakers, participant === ctx.me ? currentVerdicts(ctx) : ctx.state.verdicts, participant);
  return { all, total: all.length, done: all.length - open.length, open };
}

function keyFacts(camping, questions) {
  const minutes = driveMinutes(camping);
  const pool = factValue(camping, "heatedToddlerPool");
  const amount = price(camping);
  return [
    minutes === null ? { label: "rijtijd ?", tone: "unk" } : { label: `${formatDuration(minutes)} rijden`, tone: "" },
    pool === true ? { label: "verwarmd peuterbad", tone: "ok" } : pool === false ? { label: "geen warm peuterbad", tone: "bad" } : { label: "peuterbad ?", tone: "unk" },
    amount === null ? { label: "prijs ?", tone: "unk" } : { label: `${formatEuro(amount)} p/w`, tone: "" },
    ...questions.filter((question) => !question.includes("peuterbad")).map((question) => ({ label: question, tone: "unk" })),
  ];
}

function quickLine(camping) {
  const score = averageReview(camping.reviews);
  const count = (camping.reviews ?? []).reduce((sum, review) => sum + (review.count ?? 0), 0);
  const temperature = factValue(camping, "augMaxTempC");
  return [
    score === null ? "geen reviews" : `★ ${String(score).replace(".", ",")}${count ? ` (${count})` : ""}`,
    temperature === null ? null : `${Math.round(temperature)}° in augustus`,
  ].filter(Boolean).join(" · ");
}

const mark = (value) => (value === true ? "✓" : value === false ? "✕" : "?");

function details(camping) {
  const photos = camping.photos ?? [];
  const groups = PHOTO_ORDER.map((category) => ({ category, photos: photos.filter((photo) => photo.category === category) })).filter((group) => group.photos.length);
  return `<section class="details">
    <ul class="voorzieningen">${AMENITIES.map(([fact, label]) => {
      const value = factValue(camping, fact);
      return `<li class="v-${value === true ? "ja" : value === false ? "nee" : "onbekend"}"><span aria-hidden="true">${mark(value)}</span><span class="sr">${value === true ? "wel" : value === false ? "geen" : "onbekend:"}</span> ${esc(label)}</li>`;
    }).join("")}</ul>
    ${groups.map((group) => `<h3>${esc(CATEGORY_LABELS[group.category])}</h3>
      <div class="mozaiek">${group.photos.map((photo) => `<figure><img src="${esc(photo.src)}" alt="${esc(photo.caption)}" loading="lazy" referrerpolicy="no-referrer"><figcaption>${esc(photo.caption)}</figcaption></figure>`).join("")}</div>`).join("")}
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
  return `<div class="onthulling${isMatch ? " match" : ""}" role="status">
    <span>${isMatch ? `<strong>Match!</strong> ` : ""}${esc(camping?.name)}: ${others.map((participant) => `${esc(participant.name)} ${verdictLabel(byParticipant?.get(participant.id))}`).join(" · ")}</span>
    <button class="link" type="button" id="ongedaan">ongedaan maken</button>
  </div>`;
}

function judge(ctx, camping, kind) {
  renderDeferred = false;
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
    <p class="sub">Je hebt alle ${progress.total} campings beoordeeld en er ${likes} leuk gevonden. De matchpagina komt in de volgende stap.</p>
    <button class="knop licht" type="button" id="naar-start">Terug naar het begin</button>`;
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
  const photos = orderedPhotos(camping);
  const photo = photos[photoIndex % Math.max(photos.length, 1)];
  const { questions } = assess(camping, currentDealbreakers(ctx.state));
  ctx.app.innerHTML = `${revealBar(ctx)}
    <div class="swipe-kop"><button class="link" type="button" id="naar-start">‹ terug</button><span>${progress.done + 1} van ${progress.total}</span></div>
    <section class="kaart" id="kaart">
      ${photo ? `<img class="kaart-foto" src="${esc(photo.src)}" alt="${esc(photo.caption)}" referrerpolicy="no-referrer" draggable="false">` : ""}
      ${photos.length > 1 ? `<div class="balkjes">${photos.map((_, index) => `<i class="${index === photoIndex % photos.length ? "aan" : ""}"></i>`).join("")}</div>` : ""}
      <div class="stempel leuk">LEUK</div><div class="stempel nee">NEE</div>
      <div class="kaart-info">
        ${photo?.caption ? `<small class="bijschrift">${esc(photo.caption)}</small>` : ""}
        <h2>${esc(camping.name)}</h2>
        <p class="waar">${esc(camping.region)} · ${esc(camping.country)}</p>
        ${camping.mood ? `<p class="sfeer">${esc(camping.mood)}</p>` : ""}
        <div class="chips">${keyFacts(camping, questions).map((chip) => `<span class="chip ${chip.tone}">${esc(chip.label)}</span>`).join("")}</div>
        <p class="snel">${esc(quickLine(camping))}</p>
      </div>
    </section>
    <div class="oordeel">
      <button class="nee" type="button" aria-label="Niet leuk" id="nee">✕</button>
      <button class="leuk" type="button" aria-label="Leuk" id="leuk">♥</button>
    </div>
    <p class="meer">Scroll voor voorzieningen en meer foto's</p>
    ${details(camping)}`;

  const next = progress.open.find((item) => item.id !== camping.id);
  const nextPhoto = next && orderedPhotos(next)[0];
  if (nextPhoto) Object.assign(new Image(), { referrerPolicy: "no-referrer", src: nextPhoto.src });

  ctx.app.querySelector("#naar-start").addEventListener("click", () => { ctx.view = null; last = null; ctx.render(); window.scrollTo(0, 0); });
  ctx.app.querySelector("#nee").addEventListener("click", () => judge(ctx, camping.id, "nope"));
  ctx.app.querySelector("#leuk").addEventListener("click", () => judge(ctx, camping.id, "like"));
  ctx.app.querySelector(".kaart-foto")?.addEventListener("error", (event) => { event.target.replaceWith(Object.assign(document.createElement("div"), { className: "kaart-foto leeg", textContent: "Foto niet beschikbaar" })); });
  bindUndo(ctx);
  bindDrag(ctx, camping, photos.length);
}

function bindDrag(ctx, camping, photoCount) {
  const card = ctx.app.querySelector("#kaart");
  let start = null;
  card.addEventListener("pointerdown", (event) => {
    start = { x: event.clientX, y: event.clientY };
    dragging = true;
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener("pointermove", (event) => {
    if (!start) return;
    const dx = event.clientX - start.x;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
    card.classList.toggle("naar-leuk", dx > DRAG_THRESHOLD / 2);
    card.classList.toggle("naar-nee", dx < -DRAG_THRESHOLD / 2);
  });
  const end = (event) => {
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    dragging = false;
    if (Math.abs(dx) > DRAG_THRESHOLD) return judge(ctx, camping.id, dx > 0 ? "like" : "nope");
    card.style.transform = "";
    card.classList.remove("naar-leuk", "naar-nee");
    // A tap (no real movement) on the photo switches to the previous or next photo.
    if (event.type === "pointerup" && Math.abs(dx) < 10 && Math.abs(dy) < 10 && photoCount > 1) {
      const { left, width } = card.getBoundingClientRect();
      photoIndex = (photoIndex + (event.clientX - left < width / 2 ? photoCount - 1 : 1)) % photoCount;
      return ctx.render();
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
    if (ctx.view !== "swipe" || event.target.closest?.("input, textarea") || !shownCamping) return;
    if (event.key === "ArrowLeft") ctx.app.querySelector("#nee")?.click();
    if (event.key === "ArrowRight") ctx.app.querySelector("#leuk")?.click();
  });
}
