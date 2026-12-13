import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { handle } from "../worker/index.mjs";
import { maakD1 } from "./fixtures/d1.mjs";
import { namenUit, reislink, sqlNieuweLink, sqlNieuweReis } from "../scripts/reis.mjs";

function opzet() {
  const DB = maakD1();
  let n = 0;
  DB.sqlite.exec(sqlNieuweReis("geheim-token", ["Sam", "Noor", "Mees"], () => `d${++n}`));
  const api = async (method, pad, body, token = "geheim-token") => {
    const response = await handle(new Request(`https://test.example${pad}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), { DB });
    return { status: response.status, data: await response.json(), headers: response.headers };
  };
  return { DB, api };
}

test("zonder geldig token is er geen reis", async () => {
  const { api } = opzet();
  assert.equal((await api("GET", "/api/reis", undefined, "fout")).status, 404);
  assert.equal((await api("GET", "/api/reis", undefined, "")).status, 404);
});

test("de staat bevat de deelnemers in volgorde", async () => {
  const { api } = opzet();
  const { status, data, headers } = await api("GET", "/api/reis");
  assert.equal(status, 200);
  assert.deepEqual(data, {
    rev: 0,
    deelnemers: [{ id: "d1", naam: "Sam" }, { id: "d2", naam: "Noor" }, { id: "d3", naam: "Mees" }],
    instellingen: {},
    oordelen: [],
  });
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(headers.get("x-robots-tag"), "noindex");
});

test("een oordeel verhoogt rev en is te wijzigen en in te trekken", async () => {
  const { api } = opzet();
  assert.deepEqual((await api("PUT", "/api/reis/oordeel", { deelnemer: "d1", camping: "la-vallee", soort: "like" })).data, { rev: 1 });
  await api("PUT", "/api/reis/oordeel", { deelnemer: "d1", camping: "la-vallee", soort: "nee" });
  assert.deepEqual((await api("GET", "/api/reis")).data.oordelen, [{ deelnemer: "d1", camping: "la-vallee", soort: "nee" }]);
  await api("PUT", "/api/reis/oordeel", { deelnemer: "d1", camping: "la-vallee", soort: null });
  const { data } = await api("GET", "/api/reis");
  assert.deepEqual(data.oordelen, []);
  assert.equal((await api("GET", "/api/reis/rev")).data.rev, 3);
});

test("ongeldige oordelen worden geweigerd", async () => {
  const { api } = opzet();
  assert.equal((await api("PUT", "/api/reis/oordeel", { deelnemer: "d9", camping: "x", soort: "like" })).status, 400);
  assert.equal((await api("PUT", "/api/reis/oordeel", { deelnemer: "d1", camping: "../x", soort: "like" })).status, 400);
  assert.equal((await api("PUT", "/api/reis/oordeel", { deelnemer: "d1", camping: "x", soort: "misschien" })).status, 400);
  assert.equal((await api("GET", "/api/reis/rev")).data.rev, 0);
});

test("instellingen zijn per sleutel, laatste schrijver wint", async () => {
  const { api } = opzet();
  await api("PUT", "/api/reis/instelling", { sleutel: "dealbreakers", waarde: { rijtijd: 5 }, door: "d1" });
  await api("PUT", "/api/reis/instelling", { sleutel: "dealbreakers", waarde: { rijtijd: 6 }, door: "d2" });
  assert.deepEqual((await api("GET", "/api/reis")).data.instellingen, { dealbreakers: { waarde: { rijtijd: 6 }, door: "d2" } });
  await api("PUT", "/api/reis/instelling", { sleutel: "dealbreakers", waarde: null, door: "d2" });
  assert.deepEqual((await api("GET", "/api/reis")).data.instellingen, {});
  assert.equal((await api("PUT", "/api/reis/instelling", { sleutel: "Fout!", waarde: 1, door: "d1" })).status, 400);
  assert.equal((await api("PUT", "/api/reis/instelling", { sleutel: "x", waarde: "a".repeat(9000), door: "d1" })).status, 413);
});

test("na het boeken is de reis alleen-lezen", async () => {
  const { api } = opzet();
  await api("PUT", "/api/reis/instelling", { sleutel: "geboekt", waarde: { camping: "la-vallee" }, door: "d1" });
  assert.equal((await api("PUT", "/api/reis/oordeel", { deelnemer: "d1", camping: "x", soort: "like" })).status, 409);
  assert.equal((await api("PUT", "/api/reis/instelling", { sleutel: "dealbreakers", waarde: {}, door: "d1" })).status, 409);
  assert.equal((await api("PUT", "/api/reis/instelling", { sleutel: "geboekt", waarde: null, door: "d1" })).status, 200);
});

test("een nieuwe link maakt het oude token ongeldig en bewaart de keuzes", async () => {
  const { DB, api } = opzet();
  await api("PUT", "/api/reis/oordeel", { deelnemer: "d1", camping: "x", soort: "like" });
  DB.sqlite.exec(sqlNieuweLink("nieuw-token"));
  assert.equal((await api("GET", "/api/reis")).status, 404);
  assert.equal((await api("GET", "/api/reis", undefined, "nieuw-token")).data.oordelen.length, 1);
});

test("namen worden gecontroleerd en veilig in SQL gezet", () => {
  assert.deepEqual(namenUit(" Sam , Noor,Mees "), ["Sam", "Noor", "Mees"]);
  assert.throws(() => namenUit("Sam"));
  assert.throws(() => namenUit("Sam,sam"));
  const DB = maakD1();
  DB.sqlite.exec(sqlNieuweReis("t", ["O'Neil", "Noor"]));
  assert.equal(DB.sqlite.prepare("SELECT naam FROM deelnemer ORDER BY volgorde").get().naam, "O'Neil");
  assert.equal(reislink("abc", "https://voorbeeld.test/"), "https://voorbeeld.test/reis#r=abc");
});

test(".assetsignore laat alleen de site door", () => {
  // git check-ignore gebruikt dezelfde gitignore-syntaxis als Wrangler.
  const toets = (pad) => {
    try {
      execFileSync("git", ["-c", "core.excludesFile=.assetsignore", "check-ignore", "--no-index", "-q", pad]);
      return "weg";
    } catch {
      return "online";
    }
  };
  for (const pad of ["index.html", "reis.html", "reis.css", "campings.json", "src/reis/main.mjs", "vendor/leaflet/leaflet.js", "_headers"]) assert.equal(toets(pad), "online", pad);
  for (const pad of ["server.mjs", "worker/index.mjs", "scripts/reis.mjs", "tests/worker.test.mjs", "migrations/0001_reis.sql", "wrangler.jsonc", "package.json", "AGENTS.md", "README.md", "GLOSSARY.md", ".assetsignore", "photos/x.jpg"]) assert.equal(toets(pad), "weg", pad);
});
