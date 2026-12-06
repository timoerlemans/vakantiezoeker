// Zet campings.json eenmalig om van schema v1 (losse velden) naar v2 (facts
// met bronverwijzing, bronnen als map, foto's met categorie).
//
//   node scripts/migrate-v1.mjs [bestand]

import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const V1_FACTS = [
  "distanceKm",
  "pool",
  "slides",
  "toddlerWaterPark",
  "heatedToddlerPool",
  "heatedOutdoorPools",
  "poolHeatingNotes",
  "mobileHome3Bedrooms",
  "airConditioning",
];

const ROUTE_LABEL = /^Autoroute vanaf Rijen$/;
const ROUTE_TARGET = /route=[^%]+%2C[^%]+%3B(-?[\d.]+)%2C(-?[\d.]+)/;

export function slugify(label) {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
    .replace(/-$/, "");
}

const PHOTO_KEYWORDS = {
  accommodatie: /stacaravan|mobile home|interieur|slaapkamer|keuken|woonkamer|terras|veranda|chalet|lodge|cottage|accommodatie|lounge|hu stay|tent|bungalow/i,
  zwemmen: /bad|zwem|glij|water|aqua|lagune|golfslag|fontein|pool|stroomversnelling|splash/i,
  omgeving: /strand|zee|duin|bos|meer|rivier|omgeving|dorp|stad|kust|baai/i,
};

// Het onderwerp staat meestal vooraan in het bijschrift ("Buitenzwembad bij
// het terras"), dus het trefwoord dat het eerst voorkomt bepaalt de categorie.
export function photoCategory(caption) {
  let best = { category: "park", index: Infinity };
  for (const [category, pattern] of Object.entries(PHOTO_KEYWORDS)) {
    const index = caption.search(pattern);
    if (index !== -1 && index < best.index) best = { category, index };
  }
  return best.category;
}

function createSourceRegistry() {
  const sources = {};
  const keyByUrl = new Map();
  return {
    sources,
    add({ label, url }) {
      if (keyByUrl.has(url)) return keyByUrl.get(url);
      const base = ROUTE_LABEL.test(label) ? "route" : slugify(label) || "bron";
      let key = base;
      for (let suffix = 2; key in sources; suffix += 1) key = `${base}-${suffix}`;
      sources[key] = { label, url };
      keyByUrl.set(url, key);
      return key;
    },
  };
}

export function migrateCamping(camping) {
  if (camping.facts) return camping;
  const registry = createSourceRegistry();
  const sourceKeys = (camping.sources ?? []).map((source) => registry.add(source));
  const routeKey = sourceKeys.find((key) => key === "route");

  const facts = {};
  for (const key of V1_FACTS) {
    const value = camping[key];
    if (value === null || value === undefined) continue;
    facts[key] = { value };
    // v1 legde niet per gegeven vast welke bron het bevestigt. Alleen de
    // afstand is eenduidig te koppelen; de rest houdt de bronnen op
    // campingniveau tot het onderzoek ze per gegeven vastlegt.
    if (key === "distanceKm" && routeKey) facts[key].source = routeKey;
  }

  let location = null;
  const routeUrl = routeKey && registry.sources[routeKey].url;
  const match = routeUrl?.match(ROUTE_TARGET);
  if (match) location = { lat: Number(match[1]), lon: Number(match[2]) };

  const gallery = camping.gallery ?? {};
  const gallerySourceKey = gallery.source ? registry.add(gallery.source) : undefined;
  const photos = (gallery.photos ?? []).map(({ src, caption, source }) => ({
    src,
    caption,
    category: photoCategory(caption),
    source: source ? registry.add(source) : gallerySourceKey,
  }));
  if (gallery.captions) {
    gallery.captions.forEach((caption, tile) => {
      photos.push({ src: gallery.src, caption, category: photoCategory(caption), tile });
    });
  }

  const migrated = {
    id: camping.id,
    name: camping.name,
    country: camping.country ?? null,
    region: camping.region ?? null,
    location,
    notes: camping.notes ?? null,
    bookingUrl: camping.bookingUrl,
    facts,
    reviews: [],
    priceQuotes: camping.priceQuotes ?? {},
    sources: registry.sources,
    photos: photos.map((photo) => Object.fromEntries(Object.entries(photo).filter(([, value]) => value !== undefined))),
  };
  if (camping.isFictional) migrated.isFictional = true;
  return Object.fromEntries(Object.entries(migrated).filter(([, value]) => value !== undefined));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = new URL(process.argv[2] ?? "../campings.json", process.argv[2] ? pathToFileURL(`${process.cwd()}/`) : import.meta.url);
  const campings = JSON.parse(await readFile(file, "utf8"));
  const migrated = campings.map(migrateCamping);
  await writeFile(file, `${JSON.stringify(migrated, null, 2)}\n`);
  console.log(`${migrated.length} campings omgezet in ${file.pathname}`);
}
