// Resultaatkaarten en de fotoviewer.

import { factValue, FACETS_BY_KEY } from "../facets.mjs";
import { createCardActions } from "./actions.mjs";
import { detailHref, link } from "./dom.mjs";
import { formatFact, formatPrice, formatValue } from "./format.mjs";

export function fact(label, value) {
  const item = document.createElement("div");
  item.className = "fact";

  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.append(value);

  item.append(term, description);
  return item;
}

export function priceDetails(camping, arrivalDate) {
  const quote = camping.priceQuotes?.[arrivalDate];
  const price = document.createDocumentFragment();
  const detail = document.createElement("span");
  detail.className = "price-detail";

  if (quote) {
    const source = document.createElement("a");
    source.href = quote.sourceUrl;
    source.textContent = formatPrice(quote.amountEUR);
    source.setAttribute("aria-label", `${source.textContent}, prijsbron voor ${camping.name}`);
    price.append(source);
  } else {
    price.append("Geen tarief gevonden");
  }
  if (camping.bookingUrl) {
    const booking = document.createElement("a");
    booking.href = camping.bookingUrl;
    booking.textContent = quote?.accommodation ?? "Bekijk aanbieder";
    booking.setAttribute("aria-label", `Bekijk ${quote?.accommodation ?? "tarieven"} bij ${camping.name}`);
    detail.append(booking);
  } else if (quote) {
    detail.textContent = quote.accommodation;
  }
  if (detail.hasChildNodes()) price.append(detail);
  return price;
}

export function createPhoto({ src, caption, tile }, lazy = false) {
  const frame = document.createElement("span");
  frame.className = "photo-tile";

  const image = document.createElement("img");
  image.alt = caption;
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  if (lazy) image.loading = "lazy";
  if (tile !== undefined) {
    frame.classList.add("photo-mosaic");
    image.style.left = `${-(tile % 3) * 100}%`;
    image.style.top = `${-Math.floor(tile / 3) * 100}%`;
  }
  image.addEventListener("error", () => {
    frame.classList.add("photo-unavailable");
    frame.textContent = "Foto tijdelijk niet beschikbaar";
  });
  image.src = src;
  frame.append(image);
  return frame;
}

function createGallery(camping, photos, openPhotos) {
  const section = document.createElement("div");
  section.className = "card-gallery";

  const thumbnails = document.createElement("div");
  thumbnails.className = "photo-thumbnails";
  photos.slice(0, 3).forEach((photo, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `Vergroot foto: ${photo.caption}`);
    button.append(createPhoto(photo, true));
    button.addEventListener("click", () => openPhotos(camping, index));
    thumbnails.append(button);
  });

  const allPhotos = document.createElement("button");
  allPhotos.type = "button";
  allPhotos.className = "text-button";
  allPhotos.textContent = photos.length === 1 ? "Bekijk foto" : `Bekijk alle ${photos.length} foto’s`;
  allPhotos.addEventListener("click", () => openPhotos(camping, 0));
  section.append(thumbnails, allPhotos);
  return section;
}

export function initializePhotoViewer(dialog) {
  const title = dialog.querySelector("#photo-viewer-title");
  const image = dialog.querySelector(".photo-viewer-image");
  const caption = dialog.querySelector(".photo-viewer-caption");
  const sourceLink = dialog.querySelector(".photo-viewer-source");
  const previous = dialog.querySelector(".photo-previous");
  const next = dialog.querySelector(".photo-next");
  let photos;
  let sources;
  let index;

  function showPhoto() {
    const photo = photos[index];
    image.replaceChildren(createPhoto(photo));
    caption.textContent = `${index + 1} / ${photos.length} · ${photo.caption}`;

    const source = sources[photo.source];
    sourceLink.hidden = !source;
    if (source) {
      sourceLink.href = source.url;
      sourceLink.textContent = `Fotobron: ${source.label}`;
    }
  }

  function step(direction) {
    const count = photos.length;
    index = (index + direction + count) % count;
    showPhoto();
  }

  previous.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  });

  return (camping, firstIndex) => {
    photos = camping.photos;
    sources = camping.sources ?? {};
    index = firstIndex;
    title.textContent = camping.name;
    previous.hidden = next.hidden = photos.length < 2;
    showPhoto();
    dialog.showModal();
  };
}

const CARD_FACTS = [
  "pool",
  "slides",
  "toddlerWaterPark",
  "heatedToddlerPool",
  "heatedOutdoorPools",
  "mobileHome3Bedrooms",
  "airConditioning",
];

// Toont per wens of de camping eraan voldoet: ✓ ja, ✗ nee, ? onbekend.
export function wishSummary(match) {
  const wrapper = document.createElement("div");
  wrapper.className = "wish-summary";
  const total = match.matched.length + match.missing.length + match.unknown.length;
  const heading = document.createElement("p");
  heading.className = "wish-score";
  heading.textContent = `${match.matched.length} van ${total} wensen · ${Math.round(match.score * 100)}% match`;
  const list = document.createElement("ul");
  list.className = "wish-list";
  for (const [keys, state, symbol] of [[match.matched, "met", "✓"], [match.missing, "missing", "✗"], [match.unknown, "unknown", "?"]]) {
    for (const key of keys) {
      const item = document.createElement("li");
      item.className = `wish-${state}`;
      const label = FACETS_BY_KEY.get(key).label;
      item.textContent = `${symbol} ${label}`;
      item.setAttribute("aria-label", `${label}: ${{ met: "ja", missing: "nee", unknown: "onbekend" }[state]}`);
      list.append(item);
    }
  }
  wrapper.append(heading, list);
  return wrapper;
}

export function createCampingCard(camping, { openPhotos, arrivalDate, match, highlighted = new Set(), context }) {
  const article = document.createElement("article");
  article.className = "camping-card";

  const heading = document.createElement("div");
  heading.className = "card-heading";
  const title = document.createElement("h3");
  title.append(link(detailHref(camping), camping.name ?? "Onbekend", "camping-link"));
  heading.append(title);

  if (camping.isFictional) {
    const badge = document.createElement("span");
    badge.className = "demo-badge";
    badge.textContent = "Fictief voorbeeld";
    heading.append(badge);
  }

  if (context) heading.append(createCardActions(camping, context));

  const country = document.createElement("p");
  country.className = "card-country";
  country.textContent = [camping.country, camping.region].filter(Boolean).join(" · ") || formatFact(camping.country);
  const value = (key) => factValue(camping, key);

  const facts = document.createElement("dl");
  facts.className = "facts-grid";
  const facetFact = (key) => {
    const facet = FACETS_BY_KEY.get(key);
    const item = fact(facet.label, formatValue(facet, value(key)));
    if (highlighted.has(key)) item.classList.add("fact-filtered");
    if (value(key) === null) item.classList.add("fact-unknown");
    return item;
  };
  const distance = facetFact("distanceKm");
  distance.classList.add("distance-fact");
  const reviewScore = value("reviewScore");
  const review = fact("Reviewscore", reviewScore === null
    ? "Nog geen reviews"
    : `${formatValue(FACETS_BY_KEY.get("reviewScore"), reviewScore)} · ${value("reviewCount") ?? "?"} reviews`);
  if (highlighted.has("reviewScore")) review.classList.add("fact-filtered");
  const price = fact("Huurprijs voor 7 nachten", priceDetails(camping, arrivalDate));
  if (highlighted.has("price")) price.classList.add("fact-filtered");
  const shown = new Set(["country", "distanceKm", "reviewScore", ...CARD_FACTS]);
  facts.append(
    distance,
    price,
    review,
    ...CARD_FACTS.map(facetFact),
    // Kenmerken waarop gefilterd wordt maar die niet standaard op de kaart staan.
    ...[...highlighted].filter((key) => !shown.has(key) && FACETS_BY_KEY.has(key)).map(facetFact),
  );

  const details = document.createElement("details");
  details.className = "more-details";
  const summary = document.createElement("summary");
  summary.textContent = "Meer informatie";
  details.append(summary);

  const extraFacts = document.createElement("dl");
  extraFacts.className = "extra-facts";
  extraFacts.append(fact("Toelichting", formatFact(camping.notes)));
  if (value("poolHeatingNotes")) {
    extraFacts.append(fact("Verwarming van de baden", value("poolHeatingNotes")));
  }
  const sourceList = Object.values(camping.sources ?? {});
  if (sourceList.length) {
    const sources = document.createElement("ul");
    sources.className = "source-links";
    for (const { label, url } of sourceList) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = url;
      link.textContent = label;
      item.append(link);
      sources.append(item);
    }
    extraFacts.append(fact("Bronnen", sources));
  }
  details.append(extraFacts);

  article.append(heading, country);
  const note = context?.personal.note(camping.id);
  if (note) article.append(Object.assign(document.createElement("p"), { className: "card-note", textContent: `Notitie: ${note}` }));
  if (match) article.append(wishSummary(match));
  article.append(facts);
  const photos = camping.photos ?? [];
  if (photos.length) {
    article.append(createGallery(camping, photos, openPhotos));
  }
  article.append(details, link(detailHref(camping), "Alle details en foto’s", "detail-link"));
  return article;
}
