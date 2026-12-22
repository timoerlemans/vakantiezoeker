import assert from "node:assert/strict";
import { test } from "node:test";
import { CRITERIA, duelState, emptyRecord, fit, nextPair, nudge, profiles, ranking, recordOf, together } from "../src/trip/duels.js";

// Fictitious campings: "pool" swims best, "near" is closest, "cheap" is cheapest.
const camping = (id, facts, amount) => ({
  id,
  facts: Object.fromEntries(Object.entries(facts).map(([key, value]) => [key, { value }])),
  priceQuotes: amount === undefined ? [] : [{ amountEUR: amount }],
  reviews: [{ score: 8, scale: 10, count: 50 }],
});
const campings = [
  camping("pool", { indoorPool: true, heatedOutdoorPools: true, toddlerWaterPark: true, lazyRiver: true, slideCount: 8, driveMinutes: 420, augMaxTempC: 24 }, 1500),
  camping("near", { indoorPool: false, heatedOutdoorPools: false, toddlerWaterPark: false, lazyRiver: false, slides: false, driveMinutes: 60, augMaxTempC: 22 }, 1200),
  camping("cheap", { indoorPool: false, heatedOutdoorPools: true, toddlerWaterPark: false, lazyRiver: false, slides: true, driveMinutes: 300, augMaxTempC: 23 }, 600),
  camping("mid", { indoorPool: true, heatedOutdoorPools: false, toddlerWaterPark: false, lazyRiver: false, slides: true, driveMinutes: 200, augMaxTempC: 23 }),
  camping("plain", { indoorPool: false, heatedOutdoorPools: false, toddlerWaterPark: false, lazyRiver: false, slides: false, driveMinutes: 380, augMaxTempC: 21 }, 1400),
];
const data = profiles(campings);
const pickBy = (key) => ({ a, b }) => ({ a, b, winner: data.raw[a][key] >= data.raw[b][key] ? a : b });

test("unknown values count as the mean of the matches", () => {
  assert.equal(data.raw.mid.price, null);
  assert.equal(data.filled.mid.price, data.mean.price);
  assert.equal(data.raw.cheap.price, 1);
});

test("always choosing the best pool makes swimming weigh most and puts the pool camping first", () => {
  const duels = [];
  for (let i = 0; i < 8; i++) {
    const pair = nextPair(duels, data.filled, fit(duels, data.filled), data.ids);
    if (!pair) break;
    duels.push(pickBy("swimming")(pair));
  }
  const weights = fit(duels, data.filled);
  const heaviest = Object.entries(weights).sort((a, b) => b[1] - a[1])[0][0];
  assert.equal(heaviest, "swimming");
  assert.equal(ranking(weights, data.filled, data.ids)[0].id, "pool");
  assert.ok(Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) < 1e-9);
});

test("the duels end when every pair was shown, and duels of campings that are no longer a match are ignored", () => {
  const three = profiles(campings.slice(0, 3));
  const record = { ...emptyRecord(), duels: [{ a: "pool", b: "near", winner: "pool" }, { a: "pool", b: "cheap", winner: "pool" }, { a: "near", b: "cheap", winner: null }, { a: "pool", b: "gone", winner: "gone" }] };
  const state = duelState(record, three);
  assert.equal(state.count, 3);
  assert.equal(state.pair, null);
  assert.equal(state.done, true);
  assert.equal(duelState(emptyRecord(), data).done, false);
});

test("a stored record merges with the defaults; manual weights win over learned ones", () => {
  const settings = { "duels-p1": { value: { duels: [], manual: nudge(Object.fromEntries(CRITERIA.map(({ key }) => [key, 1 / 7])), "price", 1.6) }, by: "p1" } };
  const record = recordOf(settings, "p1");
  assert.equal(record.finished, false);
  const state = duelState(record, data);
  assert.equal(state.manual, true);
  assert.ok(state.weights.price > state.weights.drive);
});

test("together ranks on whoever likes a camping least", () => {
  const swimmer = { swimming: 0.94, drive: 0.01, price: 0.01, reviews: 0.01, kids: 0.01, stay: 0.01, weather: 0.01 };
  const driver = { swimming: 0.01, drive: 0.94, price: 0.01, reviews: 0.01, kids: 0.01, stay: 0.01, weather: 0.01 };
  const order = together([swimmer, driver], data.filled, data.ids);
  assert.notEqual(order[0].id, "pool");
  assert.notEqual(order[0].id, "near");
  assert.equal(order[0].places.length, 2);
});

test("a stored record without a duel list counts as empty instead of breaking the screen", () => {
  assert.deepEqual(recordOf({ "duels-p1": { value: { duels: null, finished: true } } }, "p1"), emptyRecord());
});
