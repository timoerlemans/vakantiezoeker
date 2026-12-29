// Eén beschrijving van elk kenmerk. Filters, kaarten, vergelijking en de
// catalogusscan lezen allemaal uit deze lijst.
//
// type:
//   bool    ja / nee / onbekend
//   number  getal, filterbaar met een bereik
//   enum    één waarde uit `options`
//   multi   lijst met waarden uit `options`
//   text    vrije toelichting, niet filterbaar
//
// priority "primary" staat direct in het filterpaneel; "more" zit achter
// "Toon meer". `defaultFilter` staat aan bij het openen van de pagina.
// `derive` berekent de waarde uit andere gegevens; zo'n kenmerk staat niet in
// `facts` van campings.json.

export const GROUPS = [
  { key: "zwemmen", label: "Zwemmen en waterpret" },
  { key: "reviews", label: "Reviews" },
  { key: "kinderen", label: "Kinderen" },
  { key: "accommodatie", label: "Accommodatie" },
  { key: "ligging", label: "Ligging en omgeving" },
  { key: "park", label: "Park" },
  { key: "weer", label: "Weer in augustus" },
];

export const PHOTO_CATEGORIES = [
  { key: "zwemmen", label: "Zwemmen" },
  { key: "accommodatie", label: "Accommodatie" },
  { key: "park", label: "Park" },
  { key: "omgeving", label: "Omgeving" },
];

const bool = (key, label, group, extra = {}) => ({ key, label, group, type: "bool", priority: "more", ...extra });
const number = (key, label, group, extra = {}) => ({ key, label, group, type: "number", priority: "more", ...extra });
const text = (key, label, group, extra = {}) => ({ key, label, group, type: "text", priority: "more", ...extra });

// Boven dit aantal telt een bron niet zwaarder. Anders bepaalt Google, met
// honderden tot duizenden reviews per camping, het gemiddelde vrijwel alleen.
const MAX_REVIEW_WEIGHT = 100;

export function averageReview(reviews = []) {
  const scored = reviews.filter(({ score, scale }) => Number.isFinite(score) && Number.isFinite(scale) && scale > 0);
  if (!scored.length) return null;
  // Weeg elke bron met het aantal reviews, tot de grens; een bron zonder aantal telt als één.
  const weight = ({ count }) => (Number.isFinite(count) && count > 0 ? Math.min(count, MAX_REVIEW_WEIGHT) : 1);
  const total = scored.reduce((sum, review) => sum + weight(review), 0);
  const average = scored.reduce((sum, review) => sum + (review.score / review.scale) * 10 * weight(review), 0) / total;
  return Math.round(average * 10) / 10;
}

const REVIEW_SOURCE_NAMES = { acsi: "ACSI", zoover: "Zoover", google: "Google", campingdirect: "Campingdirect" };

// Eén korte tekst per reviewbron, zoals "Google 4,2/5 (1.877)". Een score op 10 krijgt geen schaal erachter.
export function reviewSources(reviews = []) {
  return reviews
    .filter(({ score, scale }) => Number.isFinite(score) && Number.isFinite(scale) && scale > 0)
    .map(({ source, score, scale, count }) => {
      const name = REVIEW_SOURCE_NAMES[source] ?? source;
      const value = `${String(score).replace(".", ",")}${scale === 10 ? "" : `/${scale}`}`;
      return `${name} ${value}${Number.isFinite(count) && count > 0 ? ` (${count.toLocaleString("nl-NL")})` : ""}`;
    });
}

export const FACETS = [
  // Zwemmen en waterpret
  bool("pool", "Zwembad", "zwemmen", { priority: "primary" }),
  bool("indoorPool", "Overdekt zwembad", "zwemmen", { priority: "primary", help: "Een binnenbad of een bad met schuifdak." }),
  bool("outdoorPool", "Buitenzwembad", "zwemmen"),
  bool("heatedToddlerPool", "Peuterbad verwarmd", "zwemmen", {
    priority: "primary",
    defaultFilter: true,
    help: "Een binnenpeuterbad of een verwarmd buitenpeuterbad.",
  }),
  bool("heatedOutdoorPools", "Alle buitenbaden verwarmd", "zwemmen", {
    priority: "primary",
    defaultFilter: true,
    help: "Natuurlijke zwemvijvers en sproeiplekken zonder bad tellen niet mee.",
  }),
  text("poolHeatingNotes", "Verwarming en seizoen", "zwemmen"),
  bool("slides", "Glijbanen", "zwemmen", { priority: "primary" }),
  number("slideCount", "Aantal glijbanen", "zwemmen", { priority: "primary", min: 0, step: 1 }),
  bool("tubeSlide", "Band- of kamikazeglijbaan", "zwemmen"),
  bool("lazyRiver", "Lazy river", "zwemmen", { priority: "primary" }),
  bool("wildWaterChannel", "Wildwaterbaan of stroomversnelling", "zwemmen"),
  bool("wavePool", "Golfslagbad", "zwemmen"),
  bool("toddlerWaterPark", "Peuterwaterpark", "zwemmen", {
    priority: "primary",
    help: "Een apart peuterbad of een waterspeelplek voor jonge kinderen.",
  }),
  bool("toddlerSlide", "Glijbaantje in het peuterbad", "zwemmen"),
  bool("naturalSwimming", "Zwemvijver, meer of strand", "zwemmen"),
  bool("lifeguard", "Badmeester", "zwemmen"),
  text("poolHours", "Openingstijden zwembad", "zwemmen"),
  bool("swimShortsBan", "Strakke zwemkleding verplicht", "zwemmen", { help: "Zwemshorts zijn niet toegestaan, wat in Frankrijk vaak geldt." }),

  // Reviews
  number("reviewScore", "Reviewscore", "reviews", {
    priority: "primary",
    unit: "/ 10",
    min: 0,
    max: 10,
    step: 0.1,
    derive: (camping) => averageReview(camping.reviews),
    help: "Gemiddelde van alle bronnen, omgerekend naar een 10-puntsschaal en gewogen naar het aantal reviews. Eén bron telt voor hooguit 100 reviews mee.",
  }),
  number("reviewCount", "Aantal reviews", "reviews", {
    min: 0,
    step: 1,
    derive: (camping) => {
      const counts = (camping.reviews ?? []).map(({ count }) => count).filter(Number.isFinite);
      return counts.length ? counts.reduce((sum, count) => sum + count, 0) : null;
    },
  }),

  // Kinderen
  bool("kidsClub", "Miniclub", "kinderen", { priority: "primary" }),
  text("kidsClubAges", "Leeftijden miniclub", "kinderen"),
  bool("dutchAnimation", "Nederlandstalige animatie", "kinderen", { priority: "primary" }),
  bool("playground", "Speeltuin", "kinderen"),
  bool("indoorPlayground", "Binnenspeeltuin", "kinderen", { priority: "primary" }),
  bool("pettingZoo", "Kinderboerderij", "kinderen"),

  // Accommodatie
  bool("mobileHome3Bedrooms", "Stacaravan met 3 slaapkamers", "accommodatie", { priority: "primary" }),
  bool("airConditioning", "Airco bij 3 slaapkamers", "accommodatie", {
    priority: "primary",
    help: "Er is een stacaravan met zowel drie aparte slaapkamers als airco.",
  }),
  number("bedrooms", "Slaapkamers", "accommodatie", { min: 1, step: 1 }),
  number("maxGuests", "Maximaal aantal personen", "accommodatie", { min: 1, step: 1 }),
  number("bathrooms", "Badkamers", "accommodatie", { min: 1, step: 1 }),
  bool("secondToilet", "Tweede toilet", "accommodatie"),
  bool("dishwasher", "Vaatwasser", "accommodatie"),
  bool("coveredTerrace", "Overdekt terras", "accommodatie", { priority: "primary" }),
  number("floorAreaM2", "Oppervlakte", "accommodatie", { unit: "m²", min: 0, step: 1 }),
  bool("linenIncluded", "Bedlinnen inbegrepen", "accommodatie"),

  // Ligging en omgeving
  {
    key: "country",
    label: "Land",
    group: "ligging",
    type: "enum",
    priority: "primary",
    derive: (camping) => camping.country ?? null,
  },
  number("distanceKm", "Afstand vanaf Rijen", "ligging", { priority: "primary", unit: "km", min: 0, step: 1 }),
  number("driveMinutes", "Rijtijd vanaf Rijen", "ligging", { unit: "min", min: 0, step: 5 }),
  number("beachDistanceKm", "Afstand tot strand of zee", "ligging", { priority: "primary", unit: "km", min: 0, step: 0.1 }),
  {
    key: "landscape",
    label: "Landschap",
    group: "ligging",
    type: "multi",
    priority: "primary",
    options: ["kust", "bos", "heuvels", "meer", "rivier", "platteland"],
  },
  {
    key: "supermarket",
    label: "Supermarkt",
    group: "ligging",
    type: "enum",
    priority: "more",
    options: ["op het terrein", "op loopafstand", "met de auto"],
  },

  // Park
  number("pitchCount", "Aantal plaatsen", "park", { min: 0, step: 10 }),
  {
    key: "operator",
    label: "Keten of eigenaar",
    group: "park",
    type: "enum",
    priority: "more",
  },
  bool("restaurant", "Restaurant", "park"),
  bool("freeWifi", "Gratis wifi", "park"),
  {
    key: "shade",
    label: "Schaduw",
    group: "park",
    type: "enum",
    priority: "more",
    options: ["veel", "gemiddeld", "weinig"],
  },
  bool("carFree", "Autovrij terrein", "park"),

  // Weer in augustus
  number("augMaxTempC", "Gemiddelde maximumtemperatuur", "weer", { priority: "primary", unit: "°C", step: 0.5 }),
  number("augRainDays", "Regendagen", "weer", { unit: "dagen", min: 0, step: 1 }),
  number("augSeaTempC", "Watertemperatuur van de zee", "weer", { unit: "°C", step: 0.5 }),
];

export const FACETS_BY_KEY = new Map(FACETS.map((facet) => [facet.key, facet]));

export function factValue(camping, key) {
  const facet = FACETS_BY_KEY.get(key);
  if (facet?.derive) return facet.derive(camping) ?? null;
  return camping.facts?.[key]?.value ?? null;
}
