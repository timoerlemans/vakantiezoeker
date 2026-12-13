// Fullscreen photo viewer, shared by the catalogue and the trip flow.
// A modal <dialog>: swipe or use the arrow keys to flip through the photos, Esc or ✕ closes.
// Photos that fail to load drop out of the series, so you never land on an empty frame.

const STYLE = `
.lichtbak { width: 100vw; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: #000; color: #fff; overflow: hidden; }
.lichtbak::backdrop { background: #000; }
.lichtbak [hidden] { display: none !important; }
.lichtbak figure { position: absolute; inset: 0; margin: 0; display: flex; flex-direction: column; justify-content: center; touch-action: pan-y pinch-zoom; user-select: none; }
.lichtbak img { flex: 1; min-height: 0; width: 100%; object-fit: contain; transition: transform .15s; }
.lichtbak figcaption { padding: 10px 64px calc(14px + env(safe-area-inset-bottom)); text-align: center; font: .95rem/1.35 system-ui, sans-serif; color: #fffd; }
.lichtbak .lb-leeg { flex: 1; display: grid; place-items: center; color: #fff9; font: 1rem system-ui, sans-serif; }
.lichtbak button { position: absolute; z-index: 1; border: 0; border-radius: 999px; background: #0008; color: #fff; font: 1.6rem/1 system-ui, sans-serif; width: 48px; height: 48px; cursor: pointer; }
.lichtbak button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.lichtbak .lb-sluit { top: calc(10px + env(safe-area-inset-top)); right: 10px; }
.lichtbak .lb-vorige, .lichtbak .lb-volgende { top: 50%; transform: translateY(-50%); }
.lichtbak .lb-vorige { left: 10px; }
.lichtbak .lb-volgende { right: 10px; }
.lichtbak .lb-teller { position: absolute; top: calc(22px + env(safe-area-inset-top)); left: 16px; font: .9rem system-ui, sans-serif; color: #fffc; }
@media (hover: none) { .lichtbak .lb-vorige, .lichtbak .lb-volgende { display: none; } }
`;

const SWIPE = 40;
// Photo links that did not load in this browser session; other screens can skip them too.
export const failedPhotos = new Set();

let styled = false;
function addStyle() {
  if (styled) return;
  styled = true;
  document.head.append(Object.assign(document.createElement("style"), { textContent: STYLE }));
}

function button(className, label, text) {
  const element = Object.assign(document.createElement("button"), { type: "button", className, textContent: text });
  element.setAttribute("aria-label", label);
  return element;
}

// photos: [{ src, caption }]. Opens on the photo at `start` and gives focus back to the opener on close.
export function openLightbox(photos, start = 0, { title = "Foto’s" } = {}) {
  addStyle();
  const opener = document.activeElement;
  let list = photos.filter((photo) => !failedPhotos.has(photo.src));
  let index = Math.max(0, list.indexOf(photos[start]));

  const dialog = Object.assign(document.createElement("dialog"), { className: "lichtbak" });
  dialog.setAttribute("aria-label", title);
  const figure = document.createElement("figure");
  const image = Object.assign(document.createElement("img"), { referrerPolicy: "no-referrer", decoding: "async", draggable: false });
  const caption = document.createElement("figcaption");
  const empty = Object.assign(document.createElement("div"), { className: "lb-leeg", textContent: "Geen foto beschikbaar", hidden: true });
  const counter = Object.assign(document.createElement("span"), { className: "lb-teller" });
  const close = button("lb-sluit", "Sluiten", "✕");
  const previous = button("lb-vorige", "Vorige foto", "‹");
  const next = button("lb-volgende", "Volgende foto", "›");
  counter.setAttribute("aria-live", "polite");
  figure.append(image, empty, caption);
  dialog.append(figure, counter, previous, next, close);

  const show = () => {
    const photo = list[index];
    image.hidden = !photo;
    empty.hidden = Boolean(photo);
    caption.textContent = photo?.caption ?? "";
    image.alt = photo?.caption ?? "";
    if (photo && image.getAttribute("src") !== photo.src) image.src = photo.src;
    counter.textContent = list.length ? `${index + 1} / ${list.length}` : "";
    previous.hidden = next.hidden = list.length < 2;
    // Load the next photo ahead, so flipping feels instant.
    const upcoming = list[(index + 1) % list.length];
    if (upcoming && list.length > 1) Object.assign(new Image(), { referrerPolicy: "no-referrer", src: upcoming.src });
  };
  const step = (delta) => {
    if (list.length < 2) return;
    index = (index + delta + list.length) % list.length;
    show();
  };

  image.addEventListener("error", () => {
    const broken = list[index];
    if (!broken) return;
    failedPhotos.add(broken.src);
    list = list.filter((photo) => photo !== broken);
    if (index >= list.length) index = 0;
    show();
  });
  close.addEventListener("click", () => dialog.close());
  previous.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  // Keys stay inside the viewer: on the swipe screen the arrow keys would otherwise also vote.
  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
    if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
  });

  let startX = null;
  let startY = null;
  figure.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary) return;
    startX = event.clientX;
    startY = event.clientY;
  });
  figure.addEventListener("pointermove", (event) => {
    if (startX === null || list.length < 2) return;
    const dx = event.clientX - startX;
    if (Math.abs(dx) > Math.abs(event.clientY - startY)) image.style.transform = `translateX(${dx * 0.6}px)`;
  });
  const end = (event) => {
    if (startX === null) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    startX = null;
    image.style.transform = "";
    if (event.type !== "pointerup") return;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  };
  figure.addEventListener("pointerup", end);
  figure.addEventListener("pointercancel", end);

  dialog.addEventListener("close", () => {
    dialog.remove();
    // The screen behind may have re-rendered meanwhile; then find the opener again by its id.
    const target = opener?.isConnected ? opener : opener?.id && document.getElementById(opener.id);
    target?.focus?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  close.focus();
  show();
  return dialog;
}
