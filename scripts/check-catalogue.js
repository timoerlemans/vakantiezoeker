// Controleert campings.json tegen src/facets.js en toont per kenmerk hoeveel
// campings een bekende waarde hebben.
//
//   node scripts/check-catalogue.js [bestand]

import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

import { FACETS, FACETS_BY_KEY, GROUPS, PHOTO_CATEGORIES, factValue } from "../src/facets.js";

const PHOTO_CATEGORY_KEYS = new Set(PHOTO_CATEGORIES.map(({ key }) => key));
const ARRIVAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MOOD_LENGTH = 180;

function isHttps(url) {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

function checkValue(facet, value) {
  switch (facet.type) {
    case "bool":
      return typeof value === "boolean" ? null : "verwacht true of false";
    case "number":
      if (!Number.isFinite(value)) return "verwacht een getal";
      if (facet.min !== undefined && value < facet.min) return `kleiner dan ${facet.min}`;
      if (facet.max !== undefined && value > facet.max) return `groter dan ${facet.max}`;
      return null;
    case "text":
      return typeof value === "string" && value.trim() ? null : "verwacht tekst";
    case "enum":
      if (typeof value !== "string" || !value.trim()) return "verwacht tekst";
      return facet.options && !facet.options.includes(value) ? `onbekende optie "${value}"` : null;
    case "multi":
      if (!Array.isArray(value) || !value.length) return "verwacht een niet-lege lijst";
      if (new Set(value).size !== value.length) return "dubbele opties";
      return facet.options && value.some((option) => !facet.options.includes(option))
        ? `onbekende optie in ${JSON.stringify(value)}`
        : null;
    default:
      return `onbekend type ${facet.type}`;
  }
}

export function validateCatalogue(campings) {
  const errors = [];
  const warnings = [];
  const fail = (id, message) => errors.push(`${id}: ${message}`);

  if (!Array.isArray(campings) || !campings.length) return { errors: ["de catalogus is leeg"], warnings };

  const ids = new Set();
  for (const camping of campings) {
    const id = camping.id ?? "(zonder id)";
    if (!/^[a-z0-9-]+$/.test(camping.id ?? "")) fail(id, "id moet uit kleine letters, cijfers en streepjes bestaan");
    if (ids.has(camping.id)) fail(id, "dubbele id");
    ids.add(camping.id);
    if (!camping.name?.trim()) fail(id, "naam ontbreekt");
    if (camping.isFictional) fail(id, "fictieve camping in de echte catalogus");
    if (camping.bookingUrl !== undefined && !isHttps(camping.bookingUrl)) fail(id, "bookingUrl is geen https-link");
    if (camping.mood !== undefined) {
      if (typeof camping.mood !== "string" || !camping.mood.trim()) fail(id, "sfeerzin (mood) is leeg");
      else if (camping.mood.length > MAX_MOOD_LENGTH) fail(id, `sfeerzin (mood) is langer dan ${MAX_MOOD_LENGTH} tekens`);
    }

    const { lat, lon } = camping.location ?? {};
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      fail(id, "location heeft geen geldige lat/lon");
    }

    const sources = camping.sources ?? {};
    if (!Object.keys(sources).length) fail(id, "geen bronnen");
    for (const [key, source] of Object.entries(sources)) {
      if (!source?.label?.trim()) fail(id, `bron ${key} heeft geen label`);
      if (!isHttps(source?.url)) fail(id, `bron ${key} is geen https-link`);
    }
    const knownSource = (key, where) => {
      if (key !== undefined && !(key in sources)) fail(id, `${where} verwijst naar onbekende bron "${key}"`);
    };

    for (const [key, fact] of Object.entries(camping.facts ?? {})) {
      const facet = FACETS_BY_KEY.get(key);
      if (!facet) {
        fail(id, `onbekend kenmerk "${key}"`);
        continue;
      }
      if (facet.derive) {
        fail(id, `kenmerk "${key}" wordt berekend en hoort niet in facts`);
        continue;
      }
      if (fact?.value === null || fact?.value === undefined) {
        fail(id, `kenmerk "${key}" heeft geen waarde; laat een onbekend gegeven weg`);
        continue;
      }
      const problem = checkValue(facet, fact.value);
      if (problem) fail(id, `kenmerk "${key}": ${problem}`);
      knownSource(fact.source, `kenmerk "${key}"`);
      if (fact.note !== undefined && !String(fact.note).trim()) fail(id, `kenmerk "${key}" heeft een lege toelichting`);
    }

    for (const [index, review] of (camping.reviews ?? []).entries()) {
      const where = `review ${index + 1}`;
      if (!Number.isFinite(review.scale) || review.scale <= 0) fail(id, `${where}: scale ontbreekt`);
      if (!Number.isFinite(review.score) || review.score < 0 || review.score > review.scale) fail(id, `${where}: score valt buiten de schaal`);
      if (review.count !== undefined && (!Number.isInteger(review.count) || review.count < 0)) fail(id, `${where}: count is geen geheel getal`);
      if (!ARRIVAL_DATE.test(review.checked ?? "")) fail(id, `${where}: checked moet een datum zijn (JJJJ-MM-DD)`);
      if (review.source === undefined) fail(id, `${where}: bron ontbreekt`);
      knownSource(review.source, where);
    }

    for (const [arrivalDate, quote] of Object.entries(camping.priceQuotes ?? {})) {
      const where = `prijs ${arrivalDate}`;
      if (!ARRIVAL_DATE.test(arrivalDate)) fail(id, `${where}: geen geldige datum`);
      if (!Number.isFinite(quote.amountEUR) || quote.amountEUR <= 0) fail(id, `${where}: bedrag ontbreekt`);
      if (!quote.accommodation?.trim()) fail(id, `${where}: accommodatie ontbreekt`);
      if (!isHttps(quote.sourceUrl)) fail(id, `${where}: bron is geen https-link`);
    }

    const photos = camping.photos ?? [];
    if (photos.length < 3) fail(id, `${photos.length} foto's; minimaal 3`);
    if (new Set(photos.map(({ src, tile }) => `${src}#${tile ?? ""}`)).size !== photos.length) fail(id, "dubbele foto");
    for (const [index, photo] of photos.entries()) {
      const where = `foto ${index + 1}`;
      if (!isHttps(photo.src)) fail(id, `${where}: geen https-link`);
      if (!photo.caption?.trim()) fail(id, `${where}: bijschrift ontbreekt`);
      if (!PHOTO_CATEGORY_KEYS.has(photo.category)) fail(id, `${where}: onbekende categorie "${photo.category}"`);
      if (photo.source === undefined) fail(id, `${where}: bron ontbreekt`);
      knownSource(photo.source, where);
    }

    const unsourced = Object.entries(camping.facts ?? {}).filter(([, fact]) => fact.source === undefined).map(([key]) => key);
    if (unsourced.length) warnings.push(`${id}: geen bron per gegeven voor ${unsourced.join(", ")}`);
  }

  return { errors, warnings };
}

export function coverageReport(campings) {
  const total = campings.length;
  return FACETS.map((facet) => {
    const known = campings.filter((camping) => factValue(camping, facet.key) !== null).length;
    const sourced = facet.derive
      ? known
      : campings.filter((camping) => camping.facts?.[facet.key]?.source !== undefined).length;
    return { key: facet.key, label: facet.label, group: facet.group, known, sourced, total };
  });
}

export function formatCoverage(rows, campings) {
  const percent = (part, whole) => `${Math.round((part / whole) * 100)}%`.padStart(4);
  const lines = [];
  for (const group of GROUPS) {
    lines.push(`\n${group.label}`);
    for (const row of rows.filter((candidate) => candidate.group === group.key)) {
      lines.push(`  ${row.label.padEnd(38)} ${percent(row.known, row.total)} bekend  ${percent(row.sourced, row.total)} met eigen bron`);
    }
  }
  const photoCounts = campings.map(({ photos = [] }) => photos.length);
  const reviewed = campings.filter(({ reviews = [] }) => reviews.length).length;
  lines.push(
    `\nFoto's: ${photoCounts.reduce((sum, count) => sum + count, 0)} totaal, ${Math.min(...photoCounts)}–${Math.max(...photoCounts)} per camping`,
    `Campings met reviews: ${reviewed} van ${campings.length}`,
  );
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fileArgument = process.argv.slice(2).find((argument) => !argument.startsWith("--"));
  const file = fileArgument
    ? new URL(fileArgument, pathToFileURL(`${process.cwd()}/`))
    : new URL("../campings.json", import.meta.url);
  const campings = JSON.parse(await readFile(file, "utf8"));
  const { errors, warnings } = validateCatalogue(campings);

  console.log(`${campings.length} campings in ${file.pathname}`);
  console.log(formatCoverage(coverageReport(campings), campings));
  if (warnings.length) console.log(`\n${warnings.length} waarschuwingen (gebruik --verbose om ze te tonen)`);
  if (process.argv.includes("--verbose")) for (const warning of warnings) console.log(`  ! ${warning}`);
  if (errors.length) {
    console.error(`\n${errors.length} fouten:`);
    for (const error of errors) console.error(`  ✗ ${error}`);
    process.exitCode = 1;
  } else {
    console.log("\nGeen fouten.");
  }
}
