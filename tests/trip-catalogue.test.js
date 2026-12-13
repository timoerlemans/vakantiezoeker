import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { assess, count, formatDuration, formatEuro, price, stack } from "../src/trip/catalogue.js";

const campings = JSON.parse(readFileSync(new URL("../campings.json", import.meta.url), "utf8"));
const make = (facts, priceQuotes) => ({ id: "x", facts: Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, { value: v }])), priceQuotes });

test("price is the lowest quote, or unknown", () => {
  assert.equal(price(make({}, { a: { amountEUR: 900 }, b: { amountEUR: 700 } })), 700);
  assert.equal(price(make({})), null);
});

test("dealbreakers filter; unknown features stay with a question mark", () => {
  const rules = { maxDriveHours: 5, maxBudget: 1000, threeBedrooms: true, heatedToddlerPool: true };
  assert.deepEqual(assess(make({ driveMinutes: 301 }), rules), { keep: false });
  assert.deepEqual(assess(make({ driveMinutes: 200, mobileHome3Bedrooms: true, heatedToddlerPool: true }, { a: { amountEUR: 1001 } }), rules), { keep: false });
  assert.deepEqual(assess(make({ driveMinutes: 200, mobileHome3Bedrooms: false, heatedToddlerPool: true }), rules), { keep: false });
  assert.deepEqual(assess(make({ driveMinutes: 200, heatedToddlerPool: true }), rules), { keep: true, questions: ["3 slaapkamers?"] });
  assert.deepEqual(assess(make({ driveMinutes: 200, mobileHome3Bedrooms: false }), { ...rules, threeBedrooms: false }), { keep: true, questions: ["verwarmd peuterbad?"] });
});

test("button counts match the decision in #24", () => {
  const loose = { threeBedrooms: false, heatedToddlerPool: false };
  assert.deepEqual([3, 4, 5, 6, 7, null].map((maxDriveHours) => stack(campings, { ...loose, maxDriveHours }).length), [21, 28, 36, 46, 60, 63]);
  const budget = count(campings, { ...loose, maxBudget: 1000 });
  assert.equal(budget.knownPrice, 14);
  assert.equal(budget.unknownPrice, 39);
});

test("durations read naturally", () => {
  assert.equal(formatDuration(45), "45 min");
  assert.equal(formatDuration(305), "5u05");
});

test("a hand check overrides an unknown fact", () => {
  const rules = { threeBedrooms: true, heatedToddlerPool: true };
  const camping = make({ heatedToddlerPool: true });
  assert.deepEqual(assess(camping, rules, { threeBedrooms: true }), { keep: true, questions: [] });
  assert.deepEqual(assess(camping, rules, { threeBedrooms: false }), { keep: false });
});

test("amounts are whole euros", () => {
  assert.equal(formatEuro(2181.5), "€ 2.182");
});
