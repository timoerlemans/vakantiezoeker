// Kaartweergave met Leaflet (staat in vendor/leaflet) en tegels van
// OpenStreetMap. Leaflet laadt pas als iemand de kaart opent.

import { FACETS_BY_KEY, factValue } from "../facets.js";
import { createSaveButton } from "./actions.js";
import { detailHref, element, link } from "./dom.js";
import { formatPrice, formatValue } from "./format.js";
import { createPhoto } from "./results.js";

export const ORIGIN = { lat: 51.589, lon: 4.919, label: "Rijen (vertrekpunt)" };

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers';

let leaflet;

export function loadLeaflet() {
  if (!leaflet) {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = "./vendor/leaflet/leaflet.css";
    document.head.append(stylesheet);
    leaflet = import("../../vendor/leaflet/leaflet-src.esm.js");
  }
  return leaflet;
}

// Leaflet renders a string as HTML; an element keeps the name plain text.
const nameLabel = (camping) => element("span", "", camping.name);

function baseMap(L, container, options = {}) {
  const map = L.map(container, { scrollWheelZoom: false, ...options });
  L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(map);
  L.circleMarker([ORIGIN.lat, ORIGIN.lon], {
    radius: 7,
    color: "#1f2a24",
    weight: 3,
    fillColor: "#ffffff",
    fillOpacity: 1,
  }).bindTooltip(ORIGIN.label).addTo(map);
  return map;
}

function popupContent(camping, context) {
  const wrapper = element("div", "map-popup");
  const photo = camping.photos?.[0];
  if (photo) wrapper.append(createPhoto(photo, true));
  const title = element("p", "map-popup-title");
  title.append(link(detailHref(camping), camping.name, "camping-link"));
  const distance = factValue(camping, "distanceKm");
  const review = factValue(camping, "reviewScore");
  const price = camping.priceQuotes?.[context.arrival]?.amountEUR;
  const facts = [
    camping.country,
    distance === null ? null : formatValue(FACETS_BY_KEY.get("distanceKm"), distance),
    price === undefined ? "geen prijs" : formatPrice(price),
    review === null ? null : `${formatValue(FACETS_BY_KEY.get("reviewScore"), review)}`,
  ].filter(Boolean);
  wrapper.append(title, element("p", "map-popup-facts", facts.join(" · ")), createSaveButton(camping, context));
  return wrapper;
}

// De grote kaart bij de resultaten. update() vervangt de markers en zoomt naar
// de gefilterde campings plus het vertrekpunt.
export async function createResultsMap(container) {
  const L = await loadLeaflet();
  const map = baseMap(L, container);
  const markers = L.layerGroup().addTo(map);
  return {
    update(campings, context) {
      markers.clearLayers();
      const points = [[ORIGIN.lat, ORIGIN.lon]];
      for (const camping of campings) {
        if (!camping.location) continue;
        const point = [camping.location.lat, camping.location.lon];
        points.push(point);
        const saved = context.personal.isSaved(camping.id);
        L.circleMarker(point, {
          radius: 8,
          color: "#ffffff",
          weight: 2,
          fillColor: saved ? "#b7791f" : "#2f6b45",
          fillOpacity: 0.95,
        })
          .bindTooltip(nameLabel(camping))
          .bindPopup(() => popupContent(camping, context), { minWidth: 220, maxWidth: 260 })
          .addTo(markers);
      }
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 9 });
    },
  };
}

// Een kleine kaart in de detailweergave met de camping en het vertrekpunt.
export async function createMiniMap(container, camping) {
  if (!camping.location) return null;
  const L = await loadLeaflet();
  const map = baseMap(L, container, { zoomControl: true });
  const point = [camping.location.lat, camping.location.lon];
  L.circleMarker(point, { radius: 9, color: "#ffffff", weight: 2, fillColor: "#2f6b45", fillOpacity: 1 })
    .bindTooltip(nameLabel(camping), { permanent: true, direction: "top", offset: [0, -8] })
    .addTo(map);
  L.polyline([[ORIGIN.lat, ORIGIN.lon], point], { color: "#2f6b45", weight: 2, dashArray: "6 6", opacity: 0.7 }).addTo(map);
  map.fitBounds(L.latLngBounds([[ORIGIN.lat, ORIGIN.lon], point]), { padding: [32, 32], maxZoom: 11 });
  return map;
}
