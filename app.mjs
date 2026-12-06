const UNKNOWN_COUNTRY_FILTER = "__unknown__";
const REQUIRED_POOL_FEATURES = ["heatedToddlerPool", "heatedOutdoorPools"];

export function formatFact(value) {
  if (value === null || value === undefined) return "Onbekend";
  if (value === true) return "Ja";
  if (value === false) return "Nee";
  return String(value);
}

export function filterCampings(campings, filters = {}) {
  const {
    country = "",
    excludedCountries = [],
    minDistanceKm = null,
    maxDistanceKm = null,
    requiredFeatures = [],
    requiredAccommodation = [],
  } = filters;
  const requirements = [...requiredFeatures, ...requiredAccommodation];
  const excluded = new Set(excludedCountries);
  const hasDistanceBounds = minDistanceKm !== null || maxDistanceKm !== null;

  return campings.filter((camping) => {
    const campingCountry = camping.country ?? UNKNOWN_COUNTRY_FILTER;
    if (country && campingCountry !== country) return false;
    if (excluded.has(campingCountry)) return false;

    const distance = camping.distanceKm;
    if (hasDistanceBounds && !Number.isFinite(distance)) return false;
    if (minDistanceKm !== null && distance < minDistanceKm) return false;
    if (maxDistanceKm !== null && distance > maxDistanceKm) return false;

    return requirements.every((field) => camping[field] === true);
  });
}

export function sortCampings(campings, sortBy = "distance", arrivalDate) {
  const sortOptions = {
    distance: { field: "distanceKm", direction: 1 },
    "price-asc": { field: "price7NightsEUR", direction: 1 },
    "price-desc": { field: "price7NightsEUR", direction: -1 },
  };
  const option = sortOptions[sortBy] ?? sortOptions.distance;
  const sortValue = option.field === "price7NightsEUR" && arrivalDate
    ? (camping) => camping.priceQuotes?.[arrivalDate]?.amountEUR
    : (camping) => camping[option.field];

  return campings
    .map((camping, index) => ({ camping, index }))
    .sort((left, right) => {
      const leftValue = sortValue(left.camping);
      const rightValue = sortValue(right.camping);
      const leftKnown = typeof leftValue === "number" && Number.isFinite(leftValue);
      const rightKnown = typeof rightValue === "number" && Number.isFinite(rightValue);

      if (!leftKnown && rightKnown) return 1;
      if (leftKnown && !rightKnown) return -1;
      if (!leftKnown && !rightKnown) return left.index - right.index;
      if (leftValue === rightValue) return left.index - right.index;

      return (leftValue - rightValue) * option.direction;
    })
    .map(({ camping }) => camping);
}

function fact(label, value) {
  const item = document.createElement("div");
  item.className = "fact";

  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.append(value);

  item.append(term, description);
  return item;
}

function formatDistance(distanceKm) {
  if (distanceKm === null || distanceKm === undefined) return formatFact(distanceKm);
  return `${formatFact(distanceKm)} km`;
}

function formatPrice(price) {
  if (price === null || price === undefined) return formatFact(price);
  return new Intl.NumberFormat("nl-NL", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price);
}

function priceDetails(camping, arrivalDate) {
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

function galleryPhotos(gallery) {
  return gallery?.photos ?? gallery?.captions?.map((caption, tileIndex) => ({
    src: gallery.src,
    caption,
    tileIndex,
  })) ?? [];
}

function createPhoto({ src, caption, tileIndex }, lazy = false) {
  const tile = document.createElement("span");
  tile.className = "photo-tile";

  const image = document.createElement("img");
  image.alt = caption;
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  if (lazy) image.loading = "lazy";
  if (tileIndex !== undefined) {
    tile.classList.add("photo-mosaic");
    image.style.left = `${-(tileIndex % 3) * 100}%`;
    image.style.top = `${-Math.floor(tileIndex / 3) * 100}%`;
  }
  image.addEventListener("error", () => {
    tile.classList.add("photo-unavailable");
    tile.textContent = "Foto tijdelijk niet beschikbaar";
  });
  image.src = src;
  tile.append(image);
  return tile;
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

function initializePhotoViewer(dialog) {
  const title = dialog.querySelector("#photo-viewer-title");
  const image = dialog.querySelector(".photo-viewer-image");
  const caption = dialog.querySelector(".photo-viewer-caption");
  const sourceLink = dialog.querySelector(".photo-viewer-source");
  const previous = dialog.querySelector(".photo-previous");
  const next = dialog.querySelector(".photo-next");
  let photos;
  let gallerySource;
  let index;

  function showPhoto() {
    const photo = photos[index];
    image.replaceChildren(createPhoto(photo));
    caption.textContent = `${index + 1} / ${photos.length} · ${photo.caption}`;

    const source = photo.source ?? gallerySource;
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
    photos = galleryPhotos(camping.gallery);
    gallerySource = camping.gallery.source;
    index = firstIndex;
    title.textContent = camping.name;
    previous.hidden = next.hidden = photos.length < 2;
    showPhoto();
    dialog.showModal();
  };
}

function createCampingCard(camping, openPhotos, arrivalDate) {
  const article = document.createElement("article");
  article.className = "camping-card";

  const heading = document.createElement("div");
  heading.className = "card-heading";
  const title = document.createElement("h3");
  title.textContent = camping.name ?? "Onbekend";
  heading.append(title);

  if (camping.isFictional) {
    const badge = document.createElement("span");
    badge.className = "demo-badge";
    badge.textContent = "Fictief voorbeeld";
    heading.append(badge);
  }

  const country = document.createElement("p");
  country.className = "card-country";
  country.textContent = formatFact(camping.country);

  const facts = document.createElement("dl");
  facts.className = "facts-grid";
  const distance = fact("Afstand vanaf Rijen", formatDistance(camping.distanceKm));
  distance.classList.add("distance-fact");
  facts.append(
    distance,
    fact("Huurprijs voor 7 nachten", priceDetails(camping, arrivalDate)),
    fact("Zwembad", formatFact(camping.pool)),
    fact("Glijbanen", formatFact(camping.slides)),
    fact("Peuterwaterpark", formatFact(camping.toddlerWaterPark)),
    fact("Peuterbad verwarmd", formatFact(camping.heatedToddlerPool)),
    fact("Alle buitenbaden verwarmd", formatFact(camping.heatedOutdoorPools)),
    fact("Mobile home, 3 slaapkamers", formatFact(camping.mobileHome3Bedrooms)),
    fact("Airco bij 3 slaapkamers", formatFact(camping.airConditioning)),
  );

  const details = document.createElement("details");
  details.className = "more-details";
  const summary = document.createElement("summary");
  summary.textContent = "Meer informatie";
  details.append(summary);

  const extraFacts = document.createElement("dl");
  extraFacts.className = "extra-facts";
  extraFacts.append(
    fact("Regio", formatFact(camping.region)),
    fact("Toelichting", formatFact(camping.notes)),
  );
  if (camping.poolHeatingNotes) {
    extraFacts.append(fact("Verwarming van de baden", camping.poolHeatingNotes));
  }
  if (camping.sources?.length) {
    const sources = document.createElement("ul");
    sources.className = "source-links";
    for (const { label, url } of camping.sources) {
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

  article.append(heading, country, facts);
  const photos = galleryPhotos(camping.gallery);
  if (photos.length) {
    article.append(createGallery(camping, photos, openPhotos));
  }
  article.append(details);
  return article;
}

function readFilters(form) {
  const checkedValues = (name) => [...form.querySelectorAll(`input[name="${name}"]:checked`)]
    .map((input) => input.value);
  const minDistance = form.elements.minDistance;
  const maxDistance = form.elements.maxDistance;

  return {
    excludedCountries: [...form.querySelectorAll('input[name="country"]:not(:checked)')]
      .map((input) => input.value),
    minDistanceKm: minDistance.value !== "" && minDistance.validity.valid ? minDistance.valueAsNumber : null,
    maxDistanceKm: maxDistance.value === "" ? null : Number(maxDistance.value),
    requiredFeatures: checkedValues("feature"),
    requiredAccommodation: checkedValues("accommodation"),
  };
}

function populateCountries(fieldset, campings) {
  const countries = [...new Set(campings.map((camping) => camping.country ?? UNKNOWN_COUNTRY_FILTER))]
    .sort((left, right) => left.localeCompare(right, "nl"));

  for (const country of countries) {
    const label = document.createElement("label");
    label.className = "check-row";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "country";
    input.value = country;
    input.defaultChecked = true;
    label.append(input, country === UNKNOWN_COUNTRY_FILTER ? "Onbekend land" : country);
    fieldset.append(label);
  }
}

async function initialize() {
  const form = document.querySelector("#filters");
  const countryFilters = document.querySelector("#country-filters");
  const sortSelect = document.querySelector("#sort-order");
  const arrivalSelect = document.querySelector("#price-arrival");
  const list = document.querySelector("#camping-list");
  const resultCount = document.querySelector("#result-count");
  const status = document.querySelector("#page-status");
  const openPhotos = initializePhotoViewer(document.querySelector("#photo-viewer"));

  try {
    const response = await fetch("./campings.json");
    if (!response.ok) throw new Error(`Laden mislukt (${response.status})`);
    const catalogue = await response.json();
    const campings = filterCampings(catalogue, { requiredFeatures: REQUIRED_POOL_FEATURES });
    populateCountries(countryFilters, campings);

    const render = () => {
      const filters = readFilters(form);
      const filtered = filterCampings(campings, filters);
      const arrivalDate = arrivalSelect.value;
      const ordered = sortCampings(filtered, sortSelect.value, arrivalDate);
      const cards = ordered.map((camping) => createCampingCard(camping, openPhotos, arrivalDate));

      list.replaceChildren(...cards);
      const count = ordered.length;
      const pricedCount = ordered.filter((camping) => camping.priceQuotes?.[arrivalDate]).length;
      resultCount.textContent = `${count} ${count === 1 ? "camping" : "campings"} · ${pricedCount} met prijs`;

      if (count === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-state";
        const { minDistanceKm, maxDistanceKm } = filters;
        const reversedDistance = minDistanceKm !== null && maxDistanceKm !== null && minDistanceKm > maxDistanceKm;
        if (!campings.length) {
          empty.textContent = "Voor geen van de campings is bevestigd dat het peuterbad en alle buitenbaden verwarmd zijn.";
        } else if (reversedDistance) {
          empty.textContent = "De minimumafstand is hoger dan de maximumafstand.";
        } else {
          empty.textContent = "Geen campings voldoen aan deze filters.";
        }
        list.append(empty);
      }
    };

    form.addEventListener("input", render);
    form.addEventListener("submit", (event) => event.preventDefault());
    form.addEventListener("reset", () => requestAnimationFrame(render));
    sortSelect.addEventListener("change", render);
    arrivalSelect.addEventListener("change", render);
    document.querySelector("#reset-filters").addEventListener("click", () => {
      form.reset();
    });

    render();
    status.textContent = "Campings geladen.";
  } catch (error) {
    status.textContent = "De campings konden niet worden geladen. Start de pagina volgens de README met de lokale webserver.";
    resultCount.textContent = "Laden mislukt";
    console.error(error);
  }
}

if (typeof document !== "undefined") {
  initialize();
}
