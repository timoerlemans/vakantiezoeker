import assert from "node:assert/strict";
import { test } from "node:test";
import { PICK_KEY, approval, approvalKey, bookingLink, choose, finaleState, fullKey, parsePrice, priceKey, wishKey } from "../src/trip/finale.js";

// Fictitious trip: four matches in joint-ranking order, "duinpan" has no known price.
const people = [{ id: "pa", name: "Ada" }, { id: "pb", name: "Bo" }, { id: "pc", name: "Cas" }];
const order = ["zeezicht", "bosrand", "duinpan", "heide"];
const campings = {
  zeezicht: { id: "zeezicht", priceQuotes: { a: { amountEUR: 900 }, b: { amountEUR: 850, sourceUrl: "https://example.org/zeezicht/prijs" } } },
  bosrand: { id: "bosrand", priceQuotes: { a: { amountEUR: 700 } }, bookingUrl: "https://example.org/bosrand" },
  duinpan: { id: "duinpan" },
  heide: { id: "heide", priceQuotes: { a: { amountEUR: 600 } } },
};
const set = (entries) => Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, { value, by: "pa" }]));
const stateOf = (settings) => finaleState(order, settings, people, campings);

test("without choices number 1 is winner and number 2 reserve", () => {
  const state = stateOf({});
  assert.equal(state.winner, "zeezicht");
  assert.equal(state.reserve, "bosrand");
  assert.deepEqual(state.shown, ["zeezicht", "bosrand", "duinpan"]);
  assert.equal(state.winnerPrice, 850);
  assert.equal(state.everyoneApproved, false);
});

test("full: the reserve becomes winner and number 3 the new reserve", () => {
  const state = stateOf(set({ [fullKey("zeezicht")]: true }));
  assert.equal(state.winner, "bosrand");
  assert.equal(state.reserve, "duinpan");
  assert.deepEqual(state.full, ["zeezicht"]);
  assert.deepEqual(state.shown, ["bosrand", "duinpan", "heide"]);
});

test("making the reserve winner swaps the two", () => {
  const state = stateOf({});
  assert.deepEqual(choose(state, "winner", "bosrand"), { winner: "bosrand", reserve: "zeezicht" });
  assert.deepEqual(choose(state, "reserve", "zeezicht"), { winner: "bosrand", reserve: "zeezicht" });
  assert.deepEqual(choose(state, "reserve", "duinpan"), { winner: "zeezicht", reserve: "duinpan" });
});

test("approvals count only while winner, reserve and price are unchanged", () => {
  const first = stateOf({});
  const approvals = Object.fromEntries(people.map((person) => [approvalKey(person.id), approval(first)]));
  assert.equal(stateOf(set(approvals)).everyoneApproved, true);
  const otherPick = stateOf(set({ ...approvals, [PICK_KEY]: choose(first, "reserve", "duinpan") }));
  assert.deepEqual(otherPick.approved, []);
  const otherPrice = stateOf(set({ ...approvals, [priceKey("zeezicht")]: 990 }));
  assert.equal(otherPrice.winnerPrice, 990);
  assert.deepEqual(otherPrice.approved, []);
});

test("no approval as long as the winner has no price", () => {
  const pick = { winner: "duinpan", reserve: "zeezicht" };
  const state = stateOf(set({ [PICK_KEY]: pick }));
  assert.equal(state.winnerPrice, null);
  const approvals = Object.fromEntries(people.map((person) => [approvalKey(person.id), approval(state)]));
  assert.equal(stateOf(set({ [PICK_KEY]: pick, ...approvals })).everyoneApproved, false);
});

test("wishes for a camping that is full no longer count", () => {
  const state = stateOf(set({ [wishKey("pa")]: "duinpan", [wishKey("pb")]: "zeezicht", [fullKey("zeezicht")]: true }));
  assert.deepEqual(state.wishes, { pa: "duinpan" });
});

test("typed prices", () => {
  assert.equal(parsePrice("1.234"), 1234);
  assert.equal(parsePrice("€ 899,50"), 900);
  assert.equal(parsePrice(" 750 "), 750);
  assert.equal(parsePrice("0"), null);
  assert.equal(parsePrice("veel"), null);
  assert.equal(parsePrice("99999"), null);
});

test("book via the camping's site, otherwise via the price page", () => {
  assert.equal(bookingLink(campings.bosrand), "https://example.org/bosrand");
  assert.equal(bookingLink(campings.zeezicht), "https://example.org/zeezicht/prijs");
  assert.equal(bookingLink(campings.duinpan), null);
});
