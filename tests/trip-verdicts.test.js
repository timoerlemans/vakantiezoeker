import assert from "node:assert/strict";
import { test } from "node:test";
import { checksFrom, likeCount, matches, singleVotes, swipeStack, verdictIndex } from "../src/trip/verdicts.js";

const camping = (id) => ({ id, facts: { mobileHome3Bedrooms: { value: true }, heatedToddlerPool: { value: true } } });
const campings = ["a", "b", "c", "d", "e"].map(camping);

test("the swipe stack leaves out own verdicts and keeps a stable order per participant", () => {
  const verdicts = [{ participant: "p1", camping: "a", kind: "like" }, { participant: "p2", camping: "b", kind: "nope" }];
  const first = swipeStack(campings, {}, verdicts, "p1");
  assert.equal(first.all.length, 5);
  assert.deepEqual(first.open.map((c) => c.id).sort(), ["b", "c", "d", "e"]);
  assert.deepEqual(swipeStack(campings, {}, verdicts, "p1").all, first.all);
  const orders = ["p1", "p2", "p3", "p4"].map((me) => swipeStack(campings, {}, [], me).all.map((c) => c.id).join(""));
  assert.ok(new Set(orders).size > 1, "different participants get different orders");
});

test("a match needs two likes out of three", () => {
  const verdicts = [
    { participant: "p1", camping: "a", kind: "like" }, { participant: "p2", camping: "a", kind: "like" },
    { participant: "p1", camping: "b", kind: "like" }, { participant: "p2", camping: "b", kind: "nope" }, { participant: "p3", camping: "b", kind: "nope" },
    { participant: "p3", camping: "c", kind: "like" },
  ];
  assert.deepEqual(matches(campings, {}, verdicts).map((c) => c.id), ["a"]);
  assert.equal(likeCount(verdictIndex(verdicts).get("b")), 1);
  assert.equal(likeCount(undefined), 0);
});

test("hand checks remove the question mark or drop the camping", () => {
  const unknown = { id: "u", facts: { heatedToddlerPool: { value: true } } };
  const list = [unknown];
  const verdicts = [{ participant: "p1", camping: "u", kind: "like" }, { participant: "p2", camping: "u", kind: "like" }];
  const settings = { "check-u": { value: { threeBedrooms: false }, by: "p1" }, dealbreakers: { value: {}, by: "p1" } };
  assert.deepEqual(checksFrom(settings), { u: { threeBedrooms: false } });
  assert.equal(matches(list, {}, verdicts).length, 1);
  assert.equal(matches(list, {}, verdicts, checksFrom(settings)).length, 0);
  assert.equal(swipeStack(list, {}, [], "p3", checksFrom(settings)).all.length, 0);
});

test("matches sort by likes; one vote lists campings with exactly one like", () => {
  const verdicts = [
    { participant: "p1", camping: "a", kind: "like" }, { participant: "p2", camping: "a", kind: "like" },
    { participant: "p1", camping: "b", kind: "like" }, { participant: "p2", camping: "b", kind: "like" }, { participant: "p3", camping: "b", kind: "like" },
    { participant: "p3", camping: "c", kind: "like" }, { participant: "p1", camping: "c", kind: "nope" },
  ];
  assert.deepEqual(matches(campings, {}, verdicts).map((c) => c.id), ["b", "a"]);
  assert.deepEqual(singleVotes(campings, {}, verdicts).map((c) => c.id), ["c"]);
});
