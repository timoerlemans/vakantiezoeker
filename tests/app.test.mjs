import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

import { filterCampings, formatFact, sortCampings } from "../app.mjs";

test("unknown facts display as Onbekend and remain distinct from Nee", () => {
  assert.equal(formatFact(null), "Onbekend");
  assert.equal(formatFact(undefined), "Onbekend");
  assert.equal(formatFact(false), "Nee");
  assert.equal(formatFact(true), "Ja");
});

test("combined filters require known matching facility and accommodation facts", () => {
  const campings = [
    { id: "match", country: "Frankrijk", distanceKm: 590, pool: true, slides: true, mobileHome3Bedrooms: true, airConditioning: true },
    { id: "too-far", country: "Frankrijk", distanceKm: 601, pool: true, slides: true, mobileHome3Bedrooms: true, airConditioning: true },
    { id: "unknown-distance", country: "Frankrijk", distanceKm: null, pool: true, slides: true, mobileHome3Bedrooms: true, airConditioning: true },
    { id: "unknown-facility", country: "Frankrijk", distanceKm: 500, pool: null, slides: true, mobileHome3Bedrooms: true, airConditioning: true },
    { id: "no-slides", country: "Frankrijk", distanceKm: 500, pool: true, slides: false, mobileHome3Bedrooms: true, airConditioning: true },
    { id: "wrong-country", country: "België", distanceKm: 500, pool: true, slides: true, mobileHome3Bedrooms: true, airConditioning: true },
    { id: "unknown-accommodation", country: "Frankrijk", distanceKm: 500, pool: true, slides: true, mobileHome3Bedrooms: true, airConditioning: null },
  ];

  const result = filterCampings(campings, {
    country: "Frankrijk",
    maxDistanceKm: 600,
    requiredFeatures: ["pool", "slides"],
    requiredAccommodation: ["mobileHome3Bedrooms", "airConditioning"],
  });

  assert.deepEqual(result.map((camping) => camping.id), ["match"]);
});

test("distance filters include both boundaries and exclude unknown distances", () => {
  const campings = [
    { id: "unknown", distanceKm: null },
    { id: "missing" },
    { id: "at-start", distanceKm: 0 },
    { id: "too-near", distanceKm: 99 },
    { id: "at-minimum", distanceKm: 100 },
    { id: "at-maximum", distanceKm: 600 },
    { id: "too-far", distanceKm: 601 },
  ];

  const inRange = filterCampings(campings, { minDistanceKm: 100, maxDistanceKm: 600 });
  assert.deepEqual(inRange.map(({ id }) => id), ["at-minimum", "at-maximum"]);
  assert.deepEqual(filterCampings(campings, { minDistanceKm: 0 }).map(({ id }) => id), [
    "at-start", "too-near", "at-minimum", "at-maximum", "too-far",
  ]);
  assert.deepEqual(filterCampings(campings, { minDistanceKm: 601, maxDistanceKm: 600 }), []);
  assert.deepEqual(filterCampings(campings), campings);
});

test("multiple country exclusions combine with distance and facility filters", () => {
  const campings = [
    { id: "excluded-near", country: "Nederland", distanceKm: 200, pool: true },
    { id: "excluded-far", country: "België", distanceKm: 450, pool: true },
    { id: "included", country: "Frankrijk", distanceKm: 600, pool: true },
    { id: "no-pool", country: "Frankrijk", distanceKm: 605, pool: false },
    { id: "below-minimum", country: "Frankrijk", distanceKm: 199, pool: true },
    { id: "unknown-country", country: null, distanceKm: 450, pool: true },
  ];

  const result = filterCampings(campings, {
    excludedCountries: ["Nederland", "België", "__unknown__"],
    minDistanceKm: 200,
    requiredFeatures: ["pool"],
  });
  assert.deepEqual(result.map(({ id }) => id), ["included"]);
  assert.deepEqual(filterCampings(campings, {
    excludedCountries: ["Nederland", "België", "Frankrijk", "__unknown__"],
  }), []);
});

test("distance sorting defaults to shortest first and leaves unknown distances last", () => {
  const campings = [
    { id: "unknown", distanceKm: null },
    { id: "far", distanceKm: 700 },
    { id: "near", distanceKm: 145 },
  ];

  assert.deepEqual(sortCampings(campings, "distance").map((camping) => camping.id), ["near", "far", "unknown"]);
});

test("price sorting supports both directions and leaves unknown prices last", () => {
  const campings = [
    { id: "unknown", price7NightsEUR: null },
    { id: "high", price7NightsEUR: 900 },
    { id: "low", price7NightsEUR: 500 },
  ];

  assert.deepEqual(sortCampings(campings, "price-asc").map((camping) => camping.id), ["low", "high", "unknown"]);
  assert.deepEqual(sortCampings(campings, "price-desc").map((camping) => camping.id), ["high", "low", "unknown"]);
});

test("price sorting compares only quotes for the selected arrival date", () => {
  const saturday = "2027-08-21";
  const monday = "2027-08-23";
  const campings = [
    { id: "saturday-only", priceQuotes: { [saturday]: { amountEUR: 450 } } },
    { id: "both", priceQuotes: { [saturday]: { amountEUR: 525 }, [monday]: { amountEUR: 490 } } },
    { id: "monday-only", priceQuotes: { [monday]: { amountEUR: 520 } } },
  ];

  assert.deepEqual(sortCampings(campings, "price-asc", saturday).map(({ id }) => id), ["saturday-only", "both", "monday-only"]);
  assert.deepEqual(sortCampings(campings, "price-desc", monday).map(({ id }) => id), ["monday-only", "both", "saturday-only"]);
});

test("the live catalogue contains real campings with unique IDs and HTTPS sources", async () => {
  const data = JSON.parse(await readFile(new URL("../campings.json", import.meta.url), "utf8"));

  assert.ok(data.length > 0);
  assert.equal(new Set(data.map((camping) => camping.id)).size, data.length);
  for (const camping of data) {
    assert.ok(!camping.isFictional, camping.id);
    assert.ok(camping.sources?.length > 0, camping.id);
    for (const source of camping.sources) {
      assert.ok(source.label.trim(), camping.id);
      assert.equal(new URL(source.url).protocol, "https:", camping.id);
    }
    if (camping.bookingUrl) assert.equal(new URL(camping.bookingUrl).protocol, "https:", camping.id);
    for (const [arrivalDate, quote] of Object.entries(camping.priceQuotes ?? {})) {
      assert.match(arrivalDate, /^2027-08-(21|23)$/, camping.id);
      assert.ok(Number.isFinite(quote.amountEUR) && quote.amountEUR > 0, camping.id);
      assert.ok(quote.accommodation.trim(), camping.id);
      assert.equal(new URL(quote.sourceUrl).protocol, "https:", camping.id);
    }
    const gallery = camping.gallery;
    assert.ok(gallery?.photos?.length >= 3, `${camping.id} heeft minder dan drie foto’s`);
    assert.ok(gallery.source.label.trim(), camping.id);
    assert.equal(new URL(gallery.source.url).protocol, "https:", camping.id);
    assert.equal(new Set(gallery.photos.map(({ src }) => src)).size, gallery.photos.length, camping.id);
    for (const { src, caption, source } of gallery.photos) {
      assert.equal(new URL(src).protocol, "https:", camping.id);
      assert.ok(caption.trim(), camping.id);
      if (source) {
        assert.ok(source.label.trim(), camping.id);
        assert.equal(new URL(source.url).protocol, "https:", camping.id);
      }
    }
  }
});

test("file URL startup shows the local-server instructions without loading the module", async () => {
  const source = await readFile(new URL("../startup.js", import.meta.url), "utf8");
  const content = { hidden: false };
  const warning = { hidden: true };
  const loadedScripts = [];
  const document = {
    getElementById(id) {
      return id === "app-content" ? content : warning;
    },
    createElement() {
      return {};
    },
    head: {
      appendChild(script) {
        loadedScripts.push(script);
      },
    },
  };

  runInNewContext(source, { document, window: { location: { protocol: "file:" } } });

  assert.equal(content.hidden, true);
  assert.equal(warning.hidden, false);
  assert.deepEqual(loadedScripts, []);
});

test("HTTP startup loads the app as a JavaScript module", async () => {
  const source = await readFile(new URL("../startup.js", import.meta.url), "utf8");
  const loadedScripts = [];
  const document = {
    getElementById() {
      return { hidden: false };
    },
    createElement() {
      return {};
    },
    head: {
      appendChild(script) {
        loadedScripts.push(script);
      },
    },
  };

  runInNewContext(source, { document, window: { location: { protocol: "http:" } } });

  assert.equal(loadedScripts.length, 1);
  assert.equal(loadedScripts[0].type, "module");
  assert.equal(loadedScripts[0].src, "./app.mjs");
});

test("the Node server serves the page and assets without exposing hidden files", async () => {
  const { createStaticServer } = await import("../server.mjs");
  const server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const page = await fetch(`${baseUrl}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(await page.text(), /src="startup\.js"/);

    const dataResponse = await fetch(`${baseUrl}/campings.json`);
    assert.equal(dataResponse.status, 200);
    assert.match(dataResponse.headers.get("content-type"), /application\/json/);
    const campings = await dataResponse.json();
    assert.ok(campings.length > 0);
    const fixtures = new URL("./fixtures/campings-demo.json", import.meta.url);
    const demoCampings = JSON.parse(await readFile(fixtures, "utf8"));
    for (const camping of demoCampings) {
      const photo = await fetch(new URL(camping.gallery.src, baseUrl));
      assert.equal(photo.status, 200);
      assert.equal(photo.headers.get("content-type"), "image/webp");
      const bytes = Buffer.from(await photo.arrayBuffer());
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    }

    assert.equal((await fetch(`${baseUrl}/favicon.ico`)).status, 204);

    assert.equal((await fetch(`${baseUrl}/app.mjs`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/styles.css`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/.env`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/`, { method: "POST" })).status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
