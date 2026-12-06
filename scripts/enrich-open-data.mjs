// Vult kenmerken aan die uit open bronnen te berekenen zijn:
//   - distanceKm: afstand vanaf Rijen over de OSRM-route, alleen als die nog ontbreekt
//   - driveMinutes: rijtijd vanaf Rijen volgens dezelfde OSRM-route als de afstand
//   - augMaxTempC en augRainDays: augustus 2015–2024 uit de ERA5-heranalyse
//     (Open-Meteo), op de locatie van de camping
//   - augSeaTempC: zeewatertemperatuur in augustus 2023–2025 uit de marine-API
//     van Open-Meteo, alleen voor campings aan of bij de kust
//
// Gebruik:
//   node scripts/enrich-open-data.mjs           # toont wat er zou veranderen
//   node scripts/enrich-open-data.mjs --write   # schrijft campings.json bij
//   node scripts/enrich-open-data.mjs <id> ...  # alleen deze campings
//
// Bestaande waarden met een andere bron dan deze scripts blijven staan.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const ORIGIN = { lat: 51.589, lon: 4.919 };
export const CLIMATE_YEARS = { first: 2015, last: 2024 };
export const RAIN_DAY_MM = 1;
// De marine-API heeft zeewatertemperaturen vanaf eind 2022.
export const SEA_YEARS = { first: 2023, last: 2025 };
export const COASTAL_KM = 10;

const ROUTE_SOURCE = "route";
const CLIMATE_SOURCE = "klimaat-augustus";
const SEA_SOURCE = "zeewater-augustus";

export function routeUrl(location) {
  return `https://router.project-osrm.org/route/v1/driving/${ORIGIN.lon},${ORIGIN.lat};${location.lon},${location.lat}?overview=false`;
}

// De route op openstreetmap.org, voor de bronlink bij de afstand.
export function directionsUrl(location) {
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(`${ORIGIN.lat},${ORIGIN.lon};${location.lat},${location.lon}`)}`;
}

export function climateUrl(location, { first = CLIMATE_YEARS.first, last = CLIMATE_YEARS.last } = {}) {
  const params = new URLSearchParams({
    latitude: location.lat.toFixed(4),
    longitude: location.lon.toFixed(4),
    start_date: `${first}-08-01`,
    end_date: `${last}-08-31`,
    daily: "temperature_2m_max,precipitation_sum",
    timezone: "Europe/Berlin",
  });
  return `https://archive-api.open-meteo.com/v1/archive?${params}`;
}

export function seaTempUrl(location, { first = SEA_YEARS.first, last = SEA_YEARS.last } = {}) {
  const params = new URLSearchParams({
    latitude: location.lat.toFixed(4),
    longitude: location.lon.toFixed(4),
    start_date: `${first}-08-01`,
    end_date: `${last}-08-31`,
    hourly: "sea_surface_temperature",
    timezone: "Europe/Berlin",
  });
  return `https://marine-api.open-meteo.com/v1/marine?${params}`;
}

// Een camping aan de kust of tot COASTAL_KM van zee.
export function isCoastal(camping) {
  if (camping.facts?.landscape?.value?.includes?.("kust")) return true;
  const km = camping.facts?.beachDistanceKm?.value;
  return Number.isFinite(km) && km <= COASTAL_KM;
}

// Gemiddelde zeewatertemperatuur over de augustusuren met een meting.
export function augustSeaTemp(hourly) {
  const values = hourly.time
    .map((time, index) => (time.slice(5, 7) === "08" ? hourly.sea_surface_temperature[index] : null))
    .filter(Number.isFinite);
  if (!values.length) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

// Rijtijd in hele minuten, afgerond op 5 minuten zoals routeplanners doen.
export function driveMinutes(durationSeconds) {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) return null;
  return Math.round(durationSeconds / 60 / 5) * 5;
}

// Gemiddelde dagmaximum en gemiddeld aantal dagen met ten minste 1 mm regen per
// augustus. Dagen buiten augustus en dagen zonder meting tellen niet mee.
export function augustStats(daily) {
  const temperatures = [];
  const rainDaysPerYear = new Map();
  daily.time.forEach((date, index) => {
    if (date.slice(5, 7) !== "08") return;
    const year = date.slice(0, 4);
    const max = daily.temperature_2m_max[index];
    const rain = daily.precipitation_sum[index];
    if (Number.isFinite(max)) temperatures.push(max);
    if (Number.isFinite(rain)) {
      rainDaysPerYear.set(year, (rainDaysPerYear.get(year) ?? 0) + (rain >= RAIN_DAY_MM ? 1 : 0));
    }
  });
  if (!temperatures.length || !rainDaysPerYear.size) return null;
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    augMaxTempC: Math.round(mean(temperatures) * 10) / 10,
    augRainDays: Math.round(mean([...rainDaysPerYear.values()])),
  };
}

// Zet de berekende waarden in een camping. Geeft de lijst wijzigingen terug.
export function applyEnrichment(camping, { minutes, km, climate, seaTemp }) {
  const changes = [];
  camping.facts ??= {};
  camping.sources ??= {};
  const set = (key, value, source, note) => {
    const current = camping.facts[key];
    if (current && current.source !== source) return;
    if (current?.value === value && current?.note === note) return;
    changes.push(`${key}: ${current?.value ?? "onbekend"} → ${value}`);
    camping.facts[key] = note ? { value, source, note } : { value, source };
  };
  // Een nieuwe camping krijgt de route en de afstand; een opgeslagen afstand
  // blijft staan (het script meldt alleen een verschil).
  if (Number.isFinite(km) && !camping.facts.distanceKm) {
    camping.sources[ROUTE_SOURCE] ??= { label: "Autoroute vanaf Rijen", url: directionsUrl(camping.location) };
    set("distanceKm", Math.round(km), ROUTE_SOURCE);
  }
  if (minutes !== null && minutes !== undefined && camping.sources[ROUTE_SOURCE]) {
    set("driveMinutes", minutes, ROUTE_SOURCE, "Zonder pauzes en files, volgens OSRM.");
  }
  if (climate) {
    camping.sources[CLIMATE_SOURCE] = {
      label: `Open-Meteo · ERA5, augustus ${CLIMATE_YEARS.first}–${CLIMATE_YEARS.last}`,
      url: climateUrl(camping.location),
    };
    const period = `Gemiddelde over augustus ${CLIMATE_YEARS.first}–${CLIMATE_YEARS.last}`;
    set("augMaxTempC", climate.augMaxTempC, CLIMATE_SOURCE, `${period} (ERA5-heranalyse, raster van ongeveer 25 km).`);
    set("augRainDays", climate.augRainDays, CLIMATE_SOURCE, `${period}: dagen met ten minste ${RAIN_DAY_MM} mm neerslag.`);
  }
  if (seaTemp !== null && seaTemp !== undefined) {
    camping.sources[SEA_SOURCE] = {
      label: `Open-Meteo · zeewatertemperatuur, augustus ${SEA_YEARS.first}–${SEA_YEARS.last}`,
      url: seaTempUrl(camping.location),
    };
    set("augSeaTempC", seaTemp, SEA_SOURCE, `Gemiddelde over augustus ${SEA_YEARS.first}–${SEA_YEARS.last} op het dichtstbijzijnde zeepunt (raster van ongeveer 9 km).`);
  }
  return changes;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Open-Meteo telt het aantal opgevraagde dagen mee in de limiet per minuut. Bij
// 429 wacht het script daarom een minuut.
async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url);
    if (response.ok) return response.json();
    const retry = response.status === 429 || response.status >= 500;
    if (!retry || attempt >= 5) throw new Error(`${response.status} bij ${url}`);
    await sleep(response.status === 429 ? 61_000 : 2000 * attempt);
  }
}

// Alleen de augustusmaanden, één verzoek per jaar.
async function augustDaily(location) {
  const daily = { time: [], temperature_2m_max: [], precipitation_sum: [] };
  for (let year = CLIMATE_YEARS.first; year <= CLIMATE_YEARS.last; year++) {
    const part = (await getJson(climateUrl(location, { first: year, last: year }))).daily;
    for (const key of Object.keys(daily)) daily[key].push(...part[key]);
  }
  return daily;
}

async function augustSea(location) {
  const hourly = { time: [], sea_surface_temperature: [] };
  for (let year = SEA_YEARS.first; year <= SEA_YEARS.last; year++) {
    const part = (await getJson(seaTempUrl(location, { first: year, last: year }))).hourly;
    for (const key of Object.keys(hourly)) hourly[key].push(...(part?.[key] ?? []));
  }
  return augustSeaTemp(hourly);
}

async function main() {
  const write = process.argv.includes("--write");
  const only = new Set(process.argv.slice(2).filter((arg) => !arg.startsWith("--")));
  const file = fileURLToPath(new URL("../campings.json", import.meta.url));
  const campings = JSON.parse(await readFile(file, "utf8"));
  let total = 0;
  for (const camping of campings) {
    if (!camping.location || (only.size && !only.has(camping.id))) continue;
    const route = await getJson(routeUrl(camping.location));
    const leg = route.routes?.[0];
    const climateDaily = await augustDaily(camping.location);
    const changes = applyEnrichment(camping, {
      minutes: leg ? driveMinutes(leg.duration) : null,
      km: leg ? leg.distance / 1000 : null,
      climate: augustStats(climateDaily),
      seaTemp: isCoastal(camping) ? await augustSea(camping.location) : null,
    });
    const routeKm = leg ? Math.round(leg.distance / 1000) : null;
    const storedKm = camping.facts.distanceKm?.value;
    const drift = routeKm !== null && storedKm !== undefined && Math.abs(routeKm - storedKm) > Math.max(5, storedKm * 0.05)
      ? ` (let op: OSRM geeft nu ${routeKm} km, opgeslagen ${storedKm} km)`
      : "";
    console.log(`${camping.id}: ${changes.length ? changes.join(", ") : "geen wijzigingen"}${drift}`);
    total += changes.length;
    await sleep(300);
  }
  if (write && total) {
    await writeFile(file, `${JSON.stringify(campings, null, 2)}\n`);
    console.log(`\n${total} wijzigingen geschreven naar campings.json.`);
  } else {
    console.log(`\n${total} wijzigingen${write ? "" : " (niet geschreven; gebruik --write)"}.`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
