// Vult de foto's van campings aan uit de galerij op een bronpagina.
//
// Gebruik:
//   node scripts/import-photos.mjs                       # alle campings met een Capfun-campingpagina
//   node scripts/import-photos.mjs id:bronsleutel ...    # één of meer gekozen pagina's
//   ... --write                                          # schrijft campings.json bij
//
// Het script neemt afbeeldingen met een alt-tekst uit de map waar de meeste
// galerijfoto's van de pagina staan. De alt-tekst wordt het bijschrift en
// bepaalt de categorie. Bestaande foto's blijven staan; nieuwe foto's vullen
// per categorie aan tot het maximum. Elke nieuwe link wordt eerst opgevraagd.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const MAX_PHOTOS = 15;
export const QUOTA = { zwemmen: 6, accommodatie: 4, park: 3, omgeving: 2 };

const IMAGE = /\.(jpe?g|webp|png)(\?|$)/i;
const decode = (text) => text
  .replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#039;", "'").replaceAll("&#39;", "'")
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));

const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1];
const folder = (src) => new URL(src).pathname.split("/").slice(0, -1).join("/");
// Dezelfde foto als .webp en als .jpg (<picture>-fallback) telt één keer.
const stem = (src) => src.replace(/\.(jpe?g|webp|png)(\?.*)?$/i, "");

// Geeft [{ src, alt }] terug: unieke afbeeldingen met alt-tekst uit de map
// met de meeste kandidaten. Zo vallen logo's en foto's van andere campings af.
export function extractGallery(html, pageUrl) {
  const found = new Map();
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const raw = attribute(tag, "data-src") ?? attribute(tag, "data-lazy-src") ?? attribute(tag, "src");
    const alt = decode(attribute(tag, "alt") ?? "").trim();
    if (!raw || !IMAGE.test(raw) || alt.split(/\s+/).length < 2) continue;
    const src = new URL(decode(raw), pageUrl).href;
    if (!found.has(stem(src))) found.set(stem(src), { src, alt });
  }
  const candidates = [...found.values()];
  const counts = new Map();
  for (const { src } of candidates) counts.set(folder(src), (counts.get(folder(src)) ?? 0) + 1);
  const [main] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  return candidates.filter(({ src }) => folder(src) === main);
}

// Kort bijschrift: zonder "op camping X in Y" aan het eind.
export function captionFromAlt(alt) {
  // "Camping X in Y: luchtfoto, stacaravans" → het deel na de dubbele punt.
  const named = /^(?:camping |vakantiepark )?(?:CAPFUN )?[^:]{0,80}:\s*(.+)$/i.exec(alt);
  let caption = (named && /camping|capfun|vakantiepark/i.test(alt.slice(0, alt.indexOf(":"))) ? named[1] : alt)
    .replace(/[,.]?\s*(?:(?:op|bij|van|in) )?(?:de )?(?:camping |vakantiepark )?CAPFUN\b.*$/i, "")
    .replace(/[,.]?\s*(?:(?:op|bij|van) )?(?:de )?(?:camping|vakantiepark|recreatiepark) [^,]* in [^,]+\.?$/i, "")
    .replace(/[\s.,]+$/, "")
    .trim();
  // Een afgeknipte zin ("… van de jachthaven en") eindigt niet op een voegwoord.
  caption = caption.replace(/\s+(en|van|met|op|bij|de|het)$/i, "");
  return caption.charAt(0).toUpperCase() + caption.slice(1);
}

const KEYWORDS = {
  zwemmen: /zwem|water ?speel|in het water|bad\b|baden\b|badje|waterglijba|waterpark|aquagym|waterspel|golfslag|lazy river|wildwater|jacuzzi|bubbelbad|sauna/i,
  accommodatie: /stacaravan|mobil-?home|chalet|cottage|lodge|bungalow|safaritent|slaapkamer|woonkamer|keuken|badkamer|accommodatie|interieur|huisje/i,
  park: /speeltuin|speelplaats|restaurant|snackbar|\bbar\b|animatie|miniclub|kinderclub|sport|pump ?track|receptie|kampwinkel|supermarkt|fiets|jeu de boules|tafeltennis|minigolf|kampeerplaats/i,
  omgeving: /te bezoeken|nabij|dichtbij|in de buurt|in de omgeving|bezienswaardig/i,
};

// De categorie van het trefwoord dat het eerst in de tekst staat. Zonder
// trefwoord: park als de tekst de camping noemt, anders omgeving.
export function categorize(alt) {
  let best = null;
  for (const [category, pattern] of Object.entries(KEYWORDS)) {
    const index = alt.search(pattern);
    if (index >= 0 && (best === null || index < best.index)) best = { category, index };
  }
  if (best) return best.category;
  return /camping|vakantiepark|recreatiepark|capfun/i.test(alt) ? "park" : "omgeving";
}

// Bestaande foto's eerst, daarna nieuwe per categorie tot het quotum en dan
// de overige in paginavolgorde tot het maximum.
export function mergePhotos(existing, candidates, source, { max = MAX_PHOTOS, quota = QUOTA } = {}) {
  const result = [...existing];
  const seen = new Set(existing.map(({ src }) => stem(src)));
  const fresh = candidates
    .filter(({ src }) => !seen.has(stem(src)))
    .map(({ src, alt }) => ({ src, caption: captionFromAlt(alt), category: categorize(alt), source }))
    .filter(({ caption }) => caption.length > 2);
  const count = (category) => result.filter((photo) => photo.category === category).length;
  const rest = [];
  for (const photo of fresh) {
    if (result.length < max && count(photo.category) < (quota[photo.category] ?? 0)) result.push(photo);
    else rest.push(photo);
  }
  for (const photo of rest) if (result.length < max) result.push(photo);
  return result;
}

const HEADERS = { "User-Agent": "Mozilla/5.0 (vakantiezoeker catalogus)" };

async function reachable(src) {
  try {
    const response = await fetch(src, { method: "HEAD", headers: HEADERS });
    return response.ok && /^image\//.test(response.headers.get("content-type") ?? "");
  } catch {
    return false;
  }
}

const CAPFUN_PAGE = /capfun\.(nl|com)\/(camping|campsite)-/;

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const picks = args.filter((arg) => arg.includes(":")).map((arg) => arg.split(":"));
  const file = fileURLToPath(new URL("../campings.json", import.meta.url));
  const campings = JSON.parse(await readFile(file, "utf8"));
  const jobs = picks.length
    ? picks.map(([id, key]) => [campings.find((camping) => camping.id === id), key])
    : campings.map((camping) => [camping, Object.entries(camping.sources).find(([, { url }]) => CAPFUN_PAGE.test(url))?.[0]]);
  let total = 0;
  for (const [camping, key] of jobs) {
    const url = camping?.sources?.[key]?.url;
    if (!url) continue;
    const response = await fetch(url, { headers: HEADERS });
    if (!response.ok) {
      console.log(`${camping.id}: ${response.status} bij ${url}`);
      continue;
    }
    const candidates = [];
    for (const candidate of extractGallery(await response.text(), url)) {
      if (camping.photos.some(({ src }) => src === candidate.src) || (await reachable(candidate.src))) candidates.push(candidate);
    }
    const before = camping.photos.length;
    camping.photos = mergePhotos(camping.photos, candidates, key);
    const added = camping.photos.slice(before);
    total += added.length;
    const byCategory = Object.entries(Object.groupBy(camping.photos, ({ category }) => category)).map(([category, list]) => `${category} ${list.length}`);
    console.log(`${camping.id}: +${added.length} (${candidates.length} kandidaten) → ${camping.photos.length} foto's: ${byCategory.join(", ")}`);
  }
  if (write && total) {
    await writeFile(file, `${JSON.stringify(campings, null, 2)}\n`);
    console.log(`\n${total} foto's toegevoegd aan campings.json.`);
  } else {
    console.log(`\n${total} foto's${write ? "" : " (niet geschreven; gebruik --write)"}.`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
