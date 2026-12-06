// Detailweergave van één camping (#camping/<id>): foto's per categorie, alle
// kenmerken met hun bron, prijzen per aankomstdag, reviews, een minikaart en
// een eigen notitie.

import { FACETS, GROUPS, PHOTO_CATEGORIES, factValue } from "../facets.mjs";
import { ARRIVAL_DATES } from "../search.mjs";
import { createCompareToggle, createSaveButton } from "./actions.mjs";
import { element, link } from "./dom.mjs";
import { formatPrice, formatValue } from "./format.mjs";
import { createMiniMap } from "./map.mjs";
import { createPhoto, fact } from "./results.mjs";

function section(title) {
  const wrapper = element("section", "detail-section");
  wrapper.append(element("h3", "", title));
  return wrapper;
}

function sourceLink(camping, key) {
  const source = camping.sources?.[key];
  if (!source) return null;
  const anchor = link(source.url, source.label, "fact-source");
  return anchor;
}

function photoSection(camping, openPhotos) {
  const photos = camping.photos ?? [];
  const wrapper = section(`Foto’s (${photos.length})`);
  if (!photos.length) {
    wrapper.append(element("p", "muted", "Nog geen foto’s."));
    return wrapper;
  }
  const categories = [...PHOTO_CATEGORIES, { key: undefined, label: "Overig" }];
  const known = new Set(PHOTO_CATEGORIES.map(({ key }) => key));
  for (const { key, label } of categories) {
    const inCategory = photos
      .map((photo, index) => ({ photo, index }))
      .filter(({ photo }) => (key === undefined ? !known.has(photo.category) : photo.category === key));
    if (!inCategory.length) continue;
    wrapper.append(element("h4", "photo-category", `${label} · ${inCategory.length}`));
    const grid = element("div", "detail-photos");
    for (const { photo, index } of inCategory) {
      const button = element("button", "detail-photo");
      button.type = "button";
      button.setAttribute("aria-label", `Vergroot foto: ${photo.caption}`);
      button.append(createPhoto(photo, true));
      button.addEventListener("click", () => openPhotos(camping, index));
      grid.append(button);
    }
    wrapper.append(grid);
  }
  return wrapper;
}

function priceSection(camping) {
  const wrapper = section("Prijzen voor 7 nachten");
  const table = element("table", "detail-table");
  const body = table.createTBody();
  for (const { value, label } of ARRIVAL_DATES) {
    const quote = camping.priceQuotes?.[value];
    const row = body.insertRow();
    row.append(element("th", "", label));
    const price = row.insertCell();
    price.className = "numeric";
    if (quote) price.append(link(quote.sourceUrl, formatPrice(quote.amountEUR)));
    else price.textContent = "Geen tarief gevonden";
    row.insertCell().textContent = quote?.accommodation ?? "";
  }
  wrapper.append(table);
  if (camping.bookingUrl) wrapper.append(link(camping.bookingUrl, "Beschikbaarheid bij de aanbieder", "external-link"));
  return wrapper;
}

function reviewSection(camping) {
  const reviews = camping.reviews ?? [];
  const wrapper = section("Reviews");
  const score = factValue(camping, "reviewScore");
  if (!reviews.length || score === null) {
    wrapper.append(element("p", "muted", "Nog geen reviewscores verzameld."));
    return wrapper;
  }
  wrapper.append(element("p", "detail-score", `${formatValue({ unit: "/ 10" }, score)} gemiddeld`));
  const list = element("ul", "review-list");
  for (const review of reviews) {
    const item = document.createElement("li");
    const source = camping.sources?.[review.source];
    const label = source ? link(source.url, source.label) : element("span", "", review.source);
    item.append(label, ` · ${formatValue({}, review.score)} / ${review.scale}`);
    if (Number.isFinite(review.count)) item.append(` · ${review.count} reviews`);
    if (review.checked) item.append(element("span", "muted", ` · gecontroleerd ${review.checked}`));
    list.append(item);
  }
  wrapper.append(list);
  return wrapper;
}

function factsSection(camping) {
  const wrapper = section("Alle kenmerken");
  for (const group of GROUPS) {
    const facets = FACETS.filter((facet) => facet.group === group.key && facet.key !== "reviewCount");
    const list = element("dl", "detail-facts");
    let known = 0;
    for (const facet of facets) {
      const value = factValue(camping, facet.key);
      if (value !== null) known++;
      const stored = camping.facts?.[facet.key];
      const content = document.createDocumentFragment();
      content.append(formatValue(facet, value));
      if (stored?.note) content.append(element("span", "fact-note", stored.note));
      const source = stored?.source && sourceLink(camping, stored.source);
      if (source) content.append(source);
      const item = fact(facet.label, content);
      if (value === null) item.classList.add("fact-unknown");
      list.append(item);
    }
    const details = element("details", "detail-group");
    details.open = known > 0;
    details.append(element("summary", "", `${group.label} · ${known} van ${facets.length} bekend`), list);
    wrapper.append(details);
  }
  return wrapper;
}

function noteSection(camping, personal) {
  const wrapper = section("Eigen notitie");
  const id = `note-${camping.id}`;
  const label = element("label", "visually-hidden", `Notitie bij ${camping.name}`);
  label.htmlFor = id;
  const textarea = element("textarea", "note-input");
  textarea.id = id;
  textarea.rows = 3;
  textarea.placeholder = "Bijvoorbeeld: navragen of het peuterbad eind augustus open is.";
  textarea.value = personal.note(camping.id);
  const status = element("p", "note-status muted");
  status.setAttribute("aria-live", "polite");
  let timer;
  textarea.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      personal.setNote(camping.id, textarea.value);
      status.textContent = "Opgeslagen in deze browser.";
    }, 400);
  });
  wrapper.append(label, textarea, status);
  return wrapper;
}

function sourcesSection(camping) {
  const wrapper = section("Bronnen");
  const list = element("ul", "source-links");
  for (const { label, url } of Object.values(camping.sources ?? {})) {
    const item = document.createElement("li");
    item.append(link(url, label));
    list.append(item);
  }
  wrapper.append(list);
  return wrapper;
}

export function createDetailView(dialog, { openPhotos }) {
  const title = dialog.querySelector("#camping-detail-title");
  const body = dialog.querySelector(".detail-body");
  const actions = dialog.querySelector(".detail-actions");
  const subtitle = dialog.querySelector(".detail-subtitle");
  let current = null;

  return {
    get campingId() {
      return current;
    },
    open(camping, context) {
      current = camping.id;
      title.textContent = camping.name;
      subtitle.textContent = [camping.country, camping.region].filter(Boolean).join(" · ");
      actions.replaceChildren(createSaveButton(camping, context), createCompareToggle(camping, context));

      const intro = element("p", "detail-notes", camping.notes ?? "");
      const mapSection = section("Ligging");
      const distance = factValue(camping, "distanceKm");
      mapSection.append(element("p", "muted", distance === null ? "Afstand onbekend." : `${formatValue({ unit: "km" }, distance)} met de auto vanaf Rijen.`));
      const mapContainer = element("div", "mini-map");
      mapSection.append(mapContainer);

      body.replaceChildren(
        intro,
        photoSection(camping, openPhotos),
        priceSection(camping),
        reviewSection(camping),
        noteSection(camping, context.personal),
        factsSection(camping),
        mapSection,
        sourcesSection(camping),
      );
      if (!dialog.open) dialog.showModal();
      body.scrollTop = 0;
      createMiniMap(mapContainer, camping).catch((error) => {
        mapContainer.replaceWith(element("p", "muted", "De kaart kon niet worden geladen."));
        console.error(error);
      });
    },
    // Werkt de knoppen bij (na bewaren of vergelijken) zonder de inhoud en de
    // scrollpositie opnieuw op te bouwen.
    refresh(camping, context) {
      if (current !== camping?.id) return;
      actions.replaceChildren(createSaveButton(camping, context), createCompareToggle(camping, context));
    },
    close() {
      current = null;
      if (dialog.open) dialog.close();
    },
  };
}
