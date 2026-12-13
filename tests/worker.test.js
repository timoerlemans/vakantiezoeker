import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { handle } from "../worker/index.js";
import { createD1 } from "./fixtures/d1.js";
import { parseNames, sqlNewLink, sqlNewTrip, tripLink } from "../scripts/trip.js";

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
  assert.equal((await api("PUT", "/api/trip/setting", { key: "x", value: "a".repeat(9000), by: "p1" })).status, 413);
});

test("once booked the trip is read-only", async () => {
  const { api } = setup();
  await api("PUT", "/api/trip/setting", { key: "booked", value: { camping: "la-vallee" }, by: "p1" });
  assert.equal((await api("PUT", "/api/trip/verdict", { participant: "p1", camping: "x", kind: "like" })).status, 409);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "dealbreakers", value: {}, by: "p1" })).status, 409);
  assert.equal((await api("PUT", "/api/trip/setting", { key: "booked", value: null, by: "p1" })).status, 200);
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
