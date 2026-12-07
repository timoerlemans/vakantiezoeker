// Leest de reviewscore en de geïnspecteerde voorzieningen van ACSI
// Eurocampings en zet die als kenmerken in campings.json.
//
// Een camping doet mee als hij een bron "acsi" heeft met de URL van zijn
// Eurocampings-pagina. Gebruik:
//   node scripts/import-acsi.mjs            # toont wat er zou veranderen
//   node scripts/import-acsi.mjs --write    # schrijft campings.json bij
//   node scripts/import-acsi.mjs --list id  # toont alle ACSI-voorzieningen van één camping
//
// ACSI laat campings jaarlijks inspecteren. De pagina bevat schema.org-gegevens
// (aggregateRating en amenityFeature); die leest dit script. Waarden uit een
// andere bron in campings.json blijven staan.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const ACSI_SOURCE = "acsi";

// De schema.org-JSON staat ge-escaped in de Next.js-stream van de pagina.
function grabJson(text, key, open, close) {
  const start = text.indexOf(`"${key}":${open}`);
  if (start < 0) return null;
  const from = text.indexOf(open, start);
  let depth = 0;
  let inString = false;
  for (let index = from; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      if (char === "\\") index++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === open) depth++;
    else if (char === close && --depth === 0) return JSON.parse(text.slice(from, index + 1));
  }
  return null;
}

// Geeft { rating, amenities } terug. amenities is een Map van de naam van een
// voorziening naar { present, properties }.
export function extractAcsi(html) {
  const text = html.replaceAll('\\"', '"').replaceAll("\\\\", "\\");
  const rating = grabJson(text, "aggregateRating", "{", "}");
  const amenities = new Map();
  for (const item of grabJson(text, "amenityFeature", "[", "]") ?? []) {
    const feature = item["@type"] === "LocationFeatureSpecification" ? item : item.valueReference;
    if (!feature?.name) continue;
    const entry = amenities.get(feature.name) ?? { present: String(feature.value) !== "false", properties: {} };
    if (feature !== item) entry.properties[item.name] = item.value;
    amenities.set(feature.name, entry);
  }
  return { rating, amenities };
}

const matching = (amenities, pattern) => [...amenities].filter(([name]) => pattern.test(name));
const has = (amenities, pattern) => matching(amenities, pattern).some(([, { present }]) => present);

// true als ACSI de voorziening noemt, false als ACSI uitdrukkelijk 'nee'
// noteert, anders undefined (niet geïnspecteerd of niet vermeld).
function flag(amenities, pattern) {
  const found = matching(amenities, pattern);
  if (!found.length) return undefined;
  return found.some(([, { present }]) => present);
}

// Het blok met de omvang van de camping: kop en waarde, zoals
// { Toerplaatsen: "450 (100–150 m²)", "Vaste jaarplaatsen": "420" }.
const SIZE_HEADINGS = ["Gebied", "Toerplaatsen", "Vaste jaarplaatsen", "Huuraccommodaties"];
export function extractSize(html) {
  const size = {};
  for (const [, heading, value] of html.matchAll(/role="heading">([^<]+)<\/h4>\s*<p[^>]*>([^<]+)<\/p>/g)) {
    if (SIZE_HEADINGS.includes(heading.trim()) && !(heading.trim() in size)) size[heading.trim()] = value.trim();
  }
  return size;
}

// Het aantal plaatsen is het totaal van toerplaatsen, vaste plaatsen en
// huuraccommodaties; de note geeft de verdeling.
export function mapSize(size) {
  const parts = [
    ["Toerplaatsen", "toerplaatsen"],
    ["Vaste jaarplaatsen", "vaste plaatsen"],
    ["Huuraccommodaties", "huuraccommodaties"],
  ]
    .map(([heading, label]) => [Number.parseInt(size[heading] ?? "", 10), label])
    .filter(([count]) => Number.isFinite(count) && count > 0);
  if (!parts.length) return null;
  const list = parts.map(([count, label]) => `${count} ${label}`);
  const text = list.length > 1 ? `${list.slice(0, -1).join(", ")} en ${list.at(-1)}` : list[0];
  const area = size.Gebied ? ` op ${size.Gebied}` : "";
  return { value: parts.reduce((sum, [count]) => sum + count, 0), note: `${text}${area}.` };
}

const parseKm = (text) => {
  const match = /([0-9]+(?:[.,][0-9]+)?)\s*(k?m)\b/i.exec(String(text ?? ""));
  if (!match) return null;
  const value = Number.parseFloat(match[1].replace(",", "."));
  return match[2].toLowerCase() === "m" ? value / 1000 : value;
};

const COAST_KM = 3;

const ANIMATION = /^(Miniclub|Animatieprogramma: kinderen)/;

// Zet ACSI-voorzieningen om naar kenmerken, alleen voor kenmerken die ACSI
// eenduidig vastlegt. Een voorziening die ACSI niet noemt blijft onbekend.
// Uitzondering: noemt ACSI wel een binnen- of buitenbad, dan is het
// zwembadonderdeel geïnspecteerd en betekent het ontbreken van de andere soort
// 'nee'.
export function mapAmenities(amenities) {
  const facts = {};
  const set = (key, value) => {
    if (value !== undefined && value !== null) facts[key] = value;
  };
  const indoor = has(amenities, /^Binnenzwembad/);
  const outdoor = has(amenities, /^Buitenzwembad/);
  if (indoor || outdoor) {
    facts.pool = true;
    facts.indoorPool = indoor;
    facts.outdoorPool = outdoor;
  }
  const [toddler] = matching(amenities, /^Peuterbad/);
  if (toddler && !toddler[1].present) facts.heatedToddlerPool = false;
  else if (toddler && /^(ja|nee)$/i.test(toddler[1].properties.Verwarmd ?? "")) {
    facts.heatedToddlerPool = /^ja$/i.test(toddler[1].properties.Verwarmd);
  }
  // Een apart peuterbad telt als peuterwaterpark (zie de uitleg in facets.mjs).
  if (has(amenities, /^Waterspeeltuin/) || toddler?.[1].present) facts.toddlerWaterPark = true;
  if (has(amenities, /glijbaan/i)) facts.slides = true;
  if (has(amenities, /golfslagbad/i)) facts.wavePool = true;
  if (has(amenities, /lazy river/i)) facts.lazyRiver = true;
  if (has(amenities, /^(Zwemmen in |Zandstrand|Grasstrand)/)) facts.naturalSwimming = true;
  set("swimShortsBan", flag(amenities, /^Zwemshorts verboden/));
  const [sea] = matching(amenities, /^Afstand tot de zee/);
  const seaKm = parseKm(sea?.[1].properties.afstand);
  if (sea?.[1].present && seaKm !== null) facts.beachDistanceKm = seaKm;

  // Landschap: alleen de kenmerken die ACSI noemt. De zee telt als kust tot
  // COAST_KM; ACSI noemt de zee al tot 10 km.
  const landscape = [];
  if (seaKm !== null && sea?.[1].present && seaKm <= COAST_KM) landscape.push("kust");
  if (has(amenities, /^Gelegen in bos/)) landscape.push("bos");
  if (has(amenities, /^(Direct aan|Gelegen aan) meer/)) landscape.push("meer");
  if (has(amenities, /^(Direct aan|Gelegen aan) rivier/)) landscape.push("rivier");
  if (landscape.length) facts.landscape = landscape;

  set("kidsClub", flag(amenities, /^Miniclub/));
  const languages = matching(amenities, ANIMATION)
    .filter(([, { present }]) => present)
    .map(([, { properties }]) => properties.talen)
    .filter(Boolean);
  if (languages.length) facts.dutchAnimation = languages.some((list) => /Nederlands/.test(list));
  set("playground", flag(amenities, /^Speeltuin/));
  set("indoorPlayground", flag(amenities, /^Indoorspeeltuin/));
  // ACSI noteert een kinderboerderij als "Dierenweide".
  set("pettingZoo", flag(amenities, /^(Kinderboerderij|Dierenweide)/));

  set("restaurant", flag(amenities, /^(Restaurant|Zelfbedieningsrestaurant)/));
  if (has(amenities, /^(Levensmiddelen|Kampwinkel)/)) facts.supermarket = "op het terrein";
  else {
    const [shop] = matching(amenities, /^Inkoopmogelijkheid/);
    const km = parseKm(shop?.[1].properties.afstand);
    if (km !== null) facts.supermarket = km <= 1 ? "op loopafstand" : "met de auto";
  }
  return facts;
}

// Score op de schaal van ACSI (1–10) met het aantal reviews.
export function mapRating(rating, checked) {
  if (!rating || !Number.isFinite(rating.ratingValue) || !(rating.reviewCount > 0)) return null;
  return {
    source: ACSI_SOURCE,
    score: rating.ratingValue,
    scale: rating.bestRating ?? 10,
    count: rating.reviewCount,
    checked,
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Werkt een camping bij en geeft { changes, conflicts } terug.
// - Onbekend of eerder door ACSI gevuld: ACSI vult of werkt bij.
// - Bekend zonder bron en ACSI zegt hetzelfde: ACSI wordt de bron.
// - Een andere bron of een tegenstrijdige waarde zonder bron blijft staan en
//   komt in conflicts, zodat iemand het met de hand kan nakijken.
export function applyAcsi(camping, { facts, notes = {}, review }) {
  const changes = [];
  const conflicts = [];
  camping.facts ??= {};
  for (const [key, value] of Object.entries(facts)) {
    const current = camping.facts[key];
    const known = current && current.value !== null && current.value !== undefined;
    if (known && current.source !== ACSI_SOURCE) {
      if (!same(current.value, value)) conflicts.push(`${key}: ${current.value} (${current.source ?? "zonder bron"}), ACSI zegt ${value}`);
      else if (!current.source) {
        current.source = ACSI_SOURCE;
        changes.push(`${key}: bron ACSI`);
      }
      continue;
    }
    if (same(current?.value, value) && (!notes[key] || current.note === notes[key])) continue;
    changes.push(`${key}: ${current?.value ?? "onbekend"} → ${value}`);
    camping.facts[key] = { ...current, value, source: ACSI_SOURCE, ...(notes[key] ? { note: notes[key] } : {}) };
  }
  if (review) {
    const previous = camping.reviews?.find((item) => item.source === ACSI_SOURCE);
    if (previous?.score !== review.score || previous?.count !== review.count) {
      camping.reviews = (camping.reviews ?? []).filter((item) => item !== previous);
      camping.reviews.push(review);
      camping.reviews.sort((a, b) => a.source.localeCompare(b.source));
      changes.push(`review: ${previous ? `${previous.score} (${previous.count})` : "geen"} → ${review.score}/${review.scale} (${review.count})`);
    }
  }
  return { changes, conflicts };
}

async function fetchPage(url) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (vakantiezoeker catalogus)" } });
    if (response.ok) return response.text();
    if (attempt >= 3 || response.status < 500) throw new Error(`${response.status} bij ${url}`);
    await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
  }
}

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const listId = args.includes("--list") ? args[args.indexOf("--list") + 1] : null;
  const file = fileURLToPath(new URL("../campings.json", import.meta.url));
  const campings = JSON.parse(await readFile(file, "utf8"));
  const checked = new Date().toISOString().slice(0, 10);
  let total = 0;
  for (const camping of campings) {
    const url = camping.sources?.[ACSI_SOURCE]?.url;
    if (!url || (listId && camping.id !== listId)) continue;
    const html = await fetchPage(url);
    const { rating, amenities } = extractAcsi(html);
    if (listId) {
      for (const [name, { present, properties }] of amenities) {
        console.log(`${present ? "+" : "-"} ${name}${Object.keys(properties).length ? ` ${JSON.stringify(properties)}` : ""}`);
      }
      console.log(rating);
      continue;
    }
    if (!amenities.size) {
      console.log(`${camping.id}: geen voorzieningen gevonden op ${url}`);
      continue;
    }
    const facts = mapAmenities(amenities);
    const notes = {};
    const size = mapSize(extractSize(html));
    if (size) {
      facts.pitchCount = size.value;
      notes.pitchCount = size.note;
    }
    const { changes, conflicts } = applyAcsi(camping, { facts, notes, review: mapRating(rating, checked) });
    console.log(`${camping.id}: ${changes.length ? changes.join(", ") : "geen wijzigingen"}`);
    for (const conflict of conflicts) console.log(`  let op: ${conflict}`);
    total += changes.length;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (listId) return;
  if (write && total) {
    await writeFile(file, `${JSON.stringify(campings, null, 2)}\n`);
    console.log(`\n${total} wijzigingen geschreven naar campings.json.`);
  } else {
    console.log(`\n${total} wijzigingen${write ? "" : " (niet geschreven; gebruik --write)"}.`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
