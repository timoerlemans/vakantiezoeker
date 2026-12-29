import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

import { coverageReport, validateCatalogue } from "../scripts/check-catalogue.js";
import { migrateCamping, photoCategory } from "../scripts/migrate-v1.js";
import { FACETS, GROUPS, averageReview, factValue, reviewSources } from "../src/facets.js";
import { formatFact } from "../src/ui/format.js";

test("unknown facts display as Onbekend and remain distinct from Nee", () => {
  assert.equal(formatFact(null), "Onbekend");
  assert.equal(formatFact(undefined), "Onbekend");
  assert.equal(formatFact(false), "Nee");
  assert.equal(formatFact(true), "Ja");
});

test("the live catalogue passes the catalogue check", async () => {
  const data = JSON.parse(await readFile(new URL("../campings.json", import.meta.url), "utf8"));
  const { errors } = validateCatalogue(data);

  assert.deepEqual(errors, []);
  assert.ok(data.length > 0);
});

test("the catalogue check reports schema, source and photo problems", () => {
  const valid = {
    id: "goed",
    name: "Goede camping",
    country: "Frankrijk",
    location: { lat: 49.3, lon: 0.07 },
    mood: "Kleine camping met binnenbad.",
    facts: { distanceKm: { value: 500, source: "route" }, slideCount: { value: 3, source: "site" } },
    reviews: [{ source: "site", score: 4.2, scale: 5, count: 10, checked: "2026-12-06" }],
    sources: {
      route: { label: "Route", url: "https://example.org/route" },
      site: { label: "Site", url: "https://example.org/" },
    },
    photos: ["a", "b", "c"].map((name) => ({ src: `https://example.org/${name}.jpg`, caption: name, category: "park", source: "site" })),
  };
  assert.deepEqual(validateCatalogue([valid]), { errors: [], warnings: [] });

  const broken = structuredClone(valid);
  broken.id = "kapot";
  broken.facts.slideCount.value = "drie";
  broken.facts.lazyRivr = { value: true };
  broken.facts.reviewScore = { value: 8 };
  broken.facts.pool = { value: true, source: "nergens" };
  broken.facts.landscape = { value: ["woestijn"] };
  broken.sources.site.url = "http://example.org/";
  broken.photos[0].category = "eten";
  broken.photos.pop();
  broken.mood = " ";
  const tooLong = { ...valid, id: "lang", mood: "x".repeat(181) };
  const { errors, warnings } = validateCatalogue([valid, broken, tooLong, { ...valid }]);
  const expected = [
    /kapot: kenmerk "slideCount": verwacht een getal/,
    /kapot: onbekend kenmerk "lazyRivr"/,
    /kapot: kenmerk "reviewScore" wordt berekend/,
    /kapot: kenmerk "pool" verwijst naar onbekende bron "nergens"/,
    /kapot: kenmerk "landscape": onbekende optie/,
    /kapot: bron site is geen https-link/,
    /kapot: foto 1: onbekende categorie "eten"/,
    /kapot: 2 foto's; minimaal 3/,
    /kapot: sfeerzin \(mood\) is leeg/,
    /lang: sfeerzin \(mood\) is langer dan 180 tekens/,
    /goed: dubbele id/,
  ];
  for (const pattern of expected) assert.ok(errors.some((error) => pattern.test(error)), `${pattern} in ${errors.join("\n")}`);
  assert.ok(warnings.some((warning) => /kapot: geen bron per gegeven voor .*landscape/.test(warning)));
});

test("facet definitions are unique, grouped and typed", () => {
  const groupKeys = new Set(GROUPS.map(({ key }) => key));
  assert.equal(new Set(FACETS.map(({ key }) => key)).size, FACETS.length);
  for (const facet of FACETS) {
    assert.ok(groupKeys.has(facet.group), facet.key);
    assert.ok(["bool", "number", "enum", "multi", "text"].includes(facet.type), facet.key);
    assert.ok(["primary", "more"].includes(facet.priority), facet.key);
    if (facet.defaultFilter) assert.equal(facet.type, "bool", facet.key);
  }
  assert.deepEqual(FACETS.filter((facet) => facet.defaultFilter).map(({ key }) => key), ["heatedToddlerPool", "heatedOutdoorPools"]);
});

test("review scores are normalised to ten points and weighted by review count", () => {
  assert.equal(averageReview([]), null);
  assert.equal(averageReview([{ score: 4, scale: 5 }]), 8);
  // 8,0 met 60 reviews en 9,0 met 20 reviews → (8 × 60 + 9 × 20) / 80 = 8,25 → 8,3
  assert.equal(averageReview([{ score: 4, scale: 5, count: 60 }, { score: 9, scale: 10, count: 20 }]), 8.3);
  assert.equal(averageReview([{ score: null, scale: 10 }, { score: 7.5, scale: 10 }]), 7.5);

  const reviewed = { reviews: [{ score: 4, scale: 5, count: 30 }, { score: 9, scale: 10, count: 10 }], country: "België" };
  assert.equal(factValue(reviewed, "reviewScore"), 8.3);
  assert.equal(factValue(reviewed, "reviewCount"), 40);
  assert.equal(factValue(reviewed, "country"), "België");
  assert.equal(factValue({}, "reviewScore"), null);
  assert.equal(factValue({}, "lazyRiver"), null);
});

test("the v1 migration keeps every fact, source and photo", () => {
  const route = "https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=51.589%2C4.919%3B49.30%2C0.07";
  const v1 = {
    id: "voorbeeld",
    name: "Voorbeeld",
    country: "Frankrijk",
    region: "Normandië",
    distanceKm: 500,
    pool: true,
    slides: false,
    heatedToddlerPool: null,
    poolHeatingNotes: "Van mei tot september.",
    price7NightsEUR: null,
    priceQuotes: { "2027-08-21": { amountEUR: 700, accommodation: "Cottage", sourceUrl: "https://example.org/prijs" } },
    notes: "Fictief.",
    sources: [
      { label: "Voorbeeld · waterpark", url: "https://example.org/" },
      { label: "Autoroute vanaf Rijen", url: route },
    ],
    gallery: {
      source: { label: "Voorbeeld · waterpark", url: "https://example.org/" },
      photos: [
        { src: "https://example.org/1.jpg", caption: "Buitenzwembad bij het terras" },
        { src: "https://example.org/2.jpg", caption: "Stacaravan met terras", source: { label: "Voorbeeld · stacaravan", url: "https://example.org/stacaravan" } },
      ],
    },
  };
  const migrated = migrateCamping(v1);

  assert.deepEqual(migrated.location, { lat: 49.3, lon: 0.07 });
  assert.deepEqual(migrated.facts, {
    distanceKm: { value: 500, source: "route" },
    pool: { value: true },
    slides: { value: false },
    poolHeatingNotes: { value: "Van mei tot september." },
  });
  assert.deepEqual(migrated.sources, {
    "voorbeeld-waterpark": { label: "Voorbeeld · waterpark", url: "https://example.org/" },
    route: { label: "Autoroute vanaf Rijen", url: route },
    "voorbeeld-stacaravan": { label: "Voorbeeld · stacaravan", url: "https://example.org/stacaravan" },
  });
  assert.deepEqual(migrated.photos.map(({ category, source }) => [category, source]), [
    ["zwemmen", "voorbeeld-waterpark"],
    ["accommodatie", "voorbeeld-stacaravan"],
  ]);
  assert.deepEqual(migrated.priceQuotes, v1.priceQuotes);
  assert.equal(migrateCamping(migrated), migrated);
});

test("photo categories follow the first subject in the caption", () => {
  assert.equal(photoCategory("Buitenzwembad bij het terras"), "zwemmen");
  assert.equal(photoCategory("Stacaravans bij het water"), "accommodatie");
  assert.equal(photoCategory("Zwemvijver met zandstrand"), "zwemmen");
  assert.equal(photoCategory("Roeivijver met dagstrand"), "omgeving");
  assert.equal(photoCategory("Camping bij zonsondergang"), "park");
});

test("the coverage report counts known and sourced facts per facet", () => {
  const rows = coverageReport([
    { facts: { lazyRiver: { value: true, source: "site" } }, reviews: [{ score: 8, scale: 10 }] },
    { facts: { lazyRiver: { value: false } } },
    { facts: {} },
  ]);
  const row = (key) => rows.find((candidate) => candidate.key === key);

  assert.deepEqual(row("lazyRiver"), { key: "lazyRiver", label: "Lazy river", group: "zwemmen", known: 2, sourced: 1, total: 3 });
  assert.equal(row("reviewScore").known, 1);
  assert.equal(row("wavePool").known, 0);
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
  assert.equal(loadedScripts[0].src, "./src/main.js");
});

test("the Node server serves the page and assets without exposing hidden files", async () => {
  const { createStaticServer } = await import("../server.js");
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
      const photo = await fetch(new URL(camping.photos[0].src, baseUrl));
      assert.equal(photo.status, 200);
      assert.equal(photo.headers.get("content-type"), "image/webp");
      const bytes = Buffer.from(await photo.arrayBuffer());
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    }

    assert.equal((await fetch(`${baseUrl}/favicon.ico`)).status, 204);

    assert.equal((await fetch(`${baseUrl}/src/main.js`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/app.js`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/styles.css`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/src/facets.js`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/.env`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/src/.env`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/src/%2e%2e/.env`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/src/%252e%252e/server.js`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/src/%252e%252e/%252e%252e/etc/passwd.json`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/scripts/check-catalogue.js`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/README.md`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/`, { method: "POST" })).status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("a review source weighs at most 100 reviews in the average", () => {
  // Precies op de grens telt elke review: (8 × 100 + 9 × 50) / 150 = 8,33 → 8,3
  assert.equal(averageReview([{ score: 4, scale: 5, count: 100 }, { score: 9, scale: 10, count: 50 }]), 8.3);
  // Boven de grens telt 3.000 als 100: (8 × 100 + 6 × 100) / 200 = 7
  assert.equal(averageReview([{ score: 4, scale: 5, count: 3000 }, { score: 6, scale: 10, count: 100 }]), 7);
  // Een bron met weinig reviews blijft licht: (8 × 100 + 5 × 4) / 104 = 7,88 → 7,9
  assert.equal(averageReview([{ score: 4, scale: 5, count: 1877 }, { score: 5, scale: 10, count: 4 }]), 7.9);
  // Het getoonde aantal blijft het echte aantal.
  assert.equal(factValue({ reviews: [{ score: 4, scale: 5, count: 1877 }, { score: 5, scale: 10, count: 4 }] }, "reviewCount"), 1881);
});

test("reviewSources shows each source with its own score and count", () => {
  assert.deepEqual(reviewSources([
    { source: "google", score: 4.2, scale: 5, count: 1877 },
    { source: "acsi", score: 8.3, scale: 10, count: 210 },
    { source: "zoover", score: 8, scale: 10 },
    { source: "campingdirect", score: null, scale: 10 },
  ]), ["Google 4,2/5 (1.877)", "ACSI 8,3 (210)", "Zoover 8"]);
  assert.deepEqual(reviewSources(), []);
});
