import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { handle } from "../worker/index.js";
import { createD1 } from "./fixtures/d1.js";
import { parseNames, sqlNewLink, sqlNewTrip, tripLink } from "../scripts/trip.js";
import { DEFAULT_DEALBREAKERS } from "../src/trip/catalogue.js";
import { duelKey, emptyRecord, equalWeights, nudge } from "../src/trip/duels.js";
import { approval, approvalKey, choose, fullKey, priceKey, wishKey } from "../src/trip/finale.js";
import { checkKey } from "../src/trip/verdicts.js";

function setup() {
  const DB = createD1();
  let n = 0;
  DB.sqlite.exec(sqlNewTrip("secret-token", ["Sam", "Noor", "Mees"], () => `p${++n}`));
  const api = async (method, path, body, token = "secret-token") => {
    const response = await handle(new Request(`https://test.example${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), { DB });
    return { status: response.status, data: await response.json(), headers: response.headers };
  };
  return { DB, api };
}

test("without a valid token there is no trip", async () => {
  const { api } = setup();
  assert.equal((await api("GET", "/api/trip", undefined, "wrong")).status, 404);
  assert.equal((await api("GET", "/api/trip", undefined, "")).status, 404);
});

test("the state lists participants in order", async () => {
  const { api } = setup();
  const { status, data, headers } = await api("GET", "/api/trip");
  assert.equal(status, 200);
  assert.deepEqual(data, {
    rev: 0,
    participants: [{ id: "p1", name: "Sam" }, { id: "p2", name: "Noor" }, { id: "p3", name: "Mees" }],
    settings: {},
    verdicts: [],
  });
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(headers.get("x-robots-tag"), "noindex");
});

test("a verdict bumps rev and can be changed and withdrawn", async () => {
  const { api } = setup();
  assert.deepEqual((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "la-vallee", kind: "like" })).data, { rev: 1 });
  await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "la-vallee", kind: "nope" });
  assert.deepEqual((await api("GET", "/api/trip")).data.verdicts, [{ participant: "p1", camping: "la-vallee", kind: "nope" }]);
  await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "la-vallee", kind: null });
  assert.deepEqual((await api("GET", "/api/trip")).data.verdicts, []);
  assert.equal((await api("GET", "/api/trip/rev")).data.rev, 3);
});

test("invalid verdicts are rejected", async () => {
  const { api } = setup();
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p9", camping: "x", kind: "like" })).status, 400);
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "../x", kind: "like" })).status, 400);
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "x", kind: "maybe" })).status, 400);
  assert.equal((await api("GET", "/api/trip/rev")).data.rev, 0);
});

test("settings are per key, last writer wins", async () => {
  const { api } = setup();
  await api("PUT", "/api/trip/setting", { key: "dealbreakers", value: { maxDriveHours: 5 }, by: "p1" });
  await api("PUT", "/api/trip/setting", { key: "dealbreakers", value: { maxDriveHours: 6 }, by: "p2" });
  assert.deepEqual((await api("GET", "/api/trip")).data.settings, { dealbreakers: { value: { maxDriveHours: 6 }, by: "p2" } });
  await api("PUT", "/api/trip/setting", { key: "dealbreakers", value: null, by: "p2" });
  assert.deepEqual((await api("GET", "/api/trip")).data.settings, {});
  assert.equal((await api("PUT", "/api/trip/setting", { key: "Bad!", value: 1, by: "p1" })).status, 400);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "wens-p1", value: "a".repeat(9000), by: "p1" })).status, 413);
});

test("once booked the trip is read-only", async () => {
  const { api } = setup();
  await api("PUT", "/api/trip/setting", { key: "booked", value: { camping: "la-vallee" }, by: "p1" });
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "x", kind: "like" })).status, 409);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "dealbreakers", value: {}, by: "p1" })).status, 409);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "booked", value: { camping: "other" }, by: "p2" })).status, 409);
  assert.deepEqual((await api("GET", "/api/trip")).data.settings, { booked: { value: { camping: "la-vallee" }, by: "p1" } });
  assert.equal((await api("GET", "/api/trip/rev")).data.rev, 1);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "booked", value: null, by: "p1" })).status, 200);
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "x", kind: "like" })).status, 200);
});

test("every setting the flow writes is accepted", async () => {
  const { api } = setup();
  const values = {
    dealbreakers: DEFAULT_DEALBREAKERS,
    wizard: { since: Date.now() },
    finale: choose({ winner: "a", reserve: null }, "winner", "b"),
    [approvalKey("p1")]: approval({ winner: "a", reserve: null, winnerPrice: 850 }),
    [wishKey("p1")]: "la-vallee",
    [fullKey("la-vallee")]: true,
    [priceKey("la-vallee")]: 850,
    [checkKey("la-vallee")]: { threeBedrooms: true },
    [duelKey("p1")]: { ...emptyRecord(), duels: [{ a: "a", b: "b", winner: null }], manual: nudge(equalWeights(), "price", 1.6), extraFrom: 6, finished: true },
    [duelKey("p2")]: emptyRecord(),
    booked: { camping: "la-vallee" },
  };
  for (const [key, value] of Object.entries(values)) assert.equal((await api("PUT", "/api/trip/setting", { key, value, by: "p1" })).status, 200, key);
});

test("unknown settings and values of the wrong shape are rejected", async () => {
  const { api } = setup();
  const wrong = [
    ["x", 1], ["constructor", {}], ["constructor-a", {}], ["prijs-", 1], ["prijs-../x", 1],
    ["duels-p1", { ...emptyRecord(), duels: null }], ["duels-p1", { ...emptyRecord(), manual: { price: 1 } }], ["duels-p1", []],
    ["duels-p1", { ...emptyRecord(), duels: Array(41).fill({ a: "a", b: "b", winner: "a" }) }],
    ["prijs-a", "850"], ["prijs-a", 1e9], ["vol-a", "ja"], ["check-a", { other: true }],
    ["booked", "a"], ["dealbreakers", { maxBudget: "<b>" }],
  ];
  for (const [key, value] of wrong) assert.equal((await api("PUT", "/api/trip/setting", { key, value, by: "p1" })).status, 400, `${key} ${JSON.stringify(value)}`);
  assert.deepEqual((await api("GET", "/api/trip")).data.settings, {});
});

test("large requests and endless rows are refused, changing what exists stays possible", async () => {
  const { DB, api } = setup();
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "x", kind: "like", extra: "a".repeat(20_000) })).status, 413);
  DB.sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
    INSERT INTO setting (trip_id, key, value) SELECT 1, 'vol-c' || i, 'true' FROM n;
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
    INSERT INTO verdict (trip_id, participant_id, camping_id, kind) SELECT 1, 'p1', 'c' || i, 'like' FROM n;`);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "vol-new", value: true, by: "p1" })).status, 413);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "vol-c1", value: true, by: "p1" })).status, 200);
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "new", kind: "like" })).status, 413);
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "c1", kind: "nope" })).status, 200);
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p2", camping: "new", kind: "like" })).status, 200);
});

test("a new link invalidates the old token and keeps the verdicts", async () => {
  const { DB, api } = setup();
  await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "x", kind: "like" });
  DB.sqlite.exec(sqlNewLink("new-token"));
  assert.equal((await api("GET", "/api/trip")).status, 404);
  assert.equal((await api("GET", "/api/trip", undefined, "new-token")).data.verdicts.length, 1);
});

test("names are validated and safely quoted in SQL", () => {
  assert.deepEqual(parseNames(" Sam , Noor,Mees "), ["Sam", "Noor", "Mees"]);
  assert.throws(() => parseNames("Sam"));
  assert.throws(() => parseNames("Sam,sam"));
  const DB = createD1();
  DB.sqlite.exec(sqlNewTrip("t", ["O'Neil", "Noor"]));
  assert.equal(DB.sqlite.prepare("SELECT name FROM participant ORDER BY position").get().name, "O'Neil");
  assert.equal(tripLink("abc", "https://example.test/"), "https://example.test/reis#r=abc");
});

test(".assetsignore only lets the site through", () => {
  // git check-ignore uses the same gitignore syntax as Wrangler.
  const status = (path) => {
    try {
      execFileSync("git", ["-c", "core.excludesFile=.assetsignore", "check-ignore", "--no-index", "-q", path]);
      return "hidden";
    } catch {
      return "public";
    }
  };
  for (const path of ["index.html", "reis.html", "reis.css", "startup.js", "campings.json", "src/trip/main.js", "vendor/leaflet/leaflet.js", "_headers"]) assert.equal(status(path), "public", path);
  for (const path of ["server.js", "worker/index.js", "scripts/trip.js", "tests/worker.test.js", "migrations/0001_trip.sql", "wrangler.jsonc", "package.json", "AGENTS.md", "README.md", "GLOSSARY.md", ".assetsignore", ".dev.vars", "photos/x.jpg"]) assert.equal(status(path), "hidden", path);
});
