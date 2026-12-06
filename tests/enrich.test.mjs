import assert from "node:assert/strict";
import test from "node:test";

import { applyEnrichment, augustStats, climateUrl, driveMinutes } from "../scripts/enrich-open-data.mjs";

test("drive time rounds to five minutes and rejects missing durations", () => {
  assert.equal(driveMinutes(0), 0);
  assert.equal(driveMinutes(7 * 60), 5);
  assert.equal(driveMinutes(3 * 3600 + 13 * 60), 195);
  assert.equal(driveMinutes(undefined), null);
  assert.equal(driveMinutes(-1), null);
});

test("August statistics ignore other months and missing measurements", () => {
  const daily = {
    time: ["2020-07-31", "2020-08-01", "2020-08-02", "2020-08-03", "2021-08-01", "2021-08-02", "2021-09-01"],
    temperature_2m_max: [40, 20, 22, null, 24, 26, 40],
    precipitation_sum: [50, 0, 1, 5, 0.9, 0, 50],
  };
  // 2020: 2 regendagen (1 mm en 5 mm), 2021: 0 → gemiddeld 1.
  assert.deepEqual(augustStats(daily), { augMaxTempC: 23, augRainDays: 1 });
  assert.equal(augustStats({ time: ["2020-07-01"], temperature_2m_max: [20], precipitation_sum: [0] }), null);
});

test("enrichment adds sourced facts and keeps values from other sources", () => {
  const camping = {
    id: "voorbeeldpark",
    location: { lat: 50.1, lon: 5.2 },
    facts: { augRainDays: { value: 9, source: "site" } },
    sources: { route: { label: "Autoroute", url: "https://example.org/route" } },
  };
  const changes = applyEnrichment(camping, { minutes: 125, climate: { augMaxTempC: 23.4, augRainDays: 8 } });
  assert.equal(camping.facts.driveMinutes.value, 125);
  assert.equal(camping.facts.driveMinutes.source, "route");
  assert.equal(camping.facts.augMaxTempC.value, 23.4);
  assert.equal(camping.facts.augMaxTempC.source, "klimaat-augustus");
  assert.equal(camping.facts.augRainDays.value, 9, "a value from another source stays");
  assert.match(camping.sources["klimaat-augustus"].url, /^https:\/\/archive-api\.open-meteo\.com\//);
  assert.equal(changes.length, 2);
  assert.deepEqual(applyEnrichment(camping, { minutes: 125, climate: { augMaxTempC: 23.4, augRainDays: 8 } }), [], "a second run changes nothing");
});

test("climate URL asks for ten Augusts at the camping's location", () => {
  const url = new URL(climateUrl({ lat: 50.123456, lon: 5.2 }));
  assert.equal(url.searchParams.get("latitude"), "50.1235");
  assert.equal(url.searchParams.get("start_date"), "2015-08-01");
  assert.equal(url.searchParams.get("end_date"), "2024-08-31");
});
