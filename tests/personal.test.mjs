import assert from "node:assert/strict";
import test from "node:test";

import { bestIndexes, compareRows, toggleCompare } from "../src/compare.mjs";
import { createPersonalStore } from "../src/personal.mjs";

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

function camping(id, facts, extra = {}) {
  return { id, name: id, facts: Object.fromEntries(Object.entries(facts).map(([key, value]) => [key, { value }])), ...extra };
}

test("the shortlist and notes survive a reload", () => {
  const storage = memoryStorage();
  const first = createPersonalStore(storage);
  let changes = 0;
  first.subscribe(() => changes++);
  first.toggleSaved("fictief-a");
  first.toggleSaved("fictief-b");
  first.toggleSaved("fictief-a");
  first.setNote("fictief-b", "Vragen naar een plek bij het zwembad");
  first.setNote("fictief-c", "   ");
  assert.equal(changes, 5);

  const reloaded = createPersonalStore(storage);
  assert.deepEqual([...reloaded.saved()], ["fictief-b"]);
  assert.equal(reloaded.isSaved("fictief-b"), true);
  assert.equal(reloaded.note("fictief-b"), "Vragen naar een plek bij het zwembad");
  assert.equal(reloaded.note("fictief-c"), "");
});

test("broken or unavailable storage falls back to an empty list without throwing", () => {
  const broken = createPersonalStore(memoryStorage({ "vakantiezoeker:persoonlijk": "{kapot" }));
  assert.deepEqual([...broken.saved()], []);

  const full = createPersonalStore({ getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } });
  full.toggleSaved("fictief-a");
  assert.equal(full.isSaved("fictief-a"), true);

  const missing = createPersonalStore(undefined);
  missing.setNote("fictief-a", "alleen dit bezoek");
  assert.equal(missing.note("fictief-a"), "alleen dit bezoek");
});

test("the comparison holds at most four campings and toggles", () => {
  let ids = [];
  for (const id of ["a", "b", "c", "d", "e"]) ids = toggleCompare(ids, id);
  assert.deepEqual(ids, ["a", "b", "c", "d"]);
  assert.deepEqual(toggleCompare(ids, "b"), ["a", "c", "d"]);
});

test("comparison rows mark differences, skip all-unknown rows and can show only differences", () => {
  const campings = [
    camping("a", { pool: true, slides: true, distanceKm: 300 }, { priceQuotes: { "2027-08-21": { amountEUR: 900 } } }),
    camping("b", { pool: true, slides: false, distanceKm: 500 }),
  ];
  const groups = compareRows(campings, { arrival: "2027-08-21" });
  const rows = Object.fromEntries(groups.flatMap((group) => group.rows).map((row) => [row.key, row]));
  assert.deepEqual(rows.price.values, [900, null]);
  assert.equal(rows.pool.differs, false);
  assert.equal(rows.slides.differs, true);
  assert.equal(rows.lazyRiver, undefined);
  assert.deepEqual(groups.map(({ key }) => key), ["prijs", "zwemmen", "ligging"]);

  const differences = compareRows(campings, { arrival: "2027-08-21", onlyDifferences: true }).flatMap((group) => group.rows);
  assert.deepEqual(differences.map(({ key }) => key), ["price", "slides", "distanceKm"]);
  assert.deepEqual([...bestIndexes(rows.distanceKm)], [0]);
  assert.deepEqual([...bestIndexes(rows.price)], []);
});
