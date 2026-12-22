// Manage trips in D1. The site itself cannot create a trip.
//
//   npm run reis:nieuw -- "Naam 1,Naam 2,Naam 3"   creates a trip and prints the trip link
//   npm run reis:nieuwe-link -- [trip-id]           gives a trip a new token
//
// Add --local to use the local database of `wrangler dev`.
// Set VAKANTIEZOEKER_URL to the Worker address to get a complete link.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

export function newToken() {
  return randomBytes(16).toString("base64url");
}

function sqlString(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function parseNames(input) {
  const names = String(input ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  if (names.length < 2) throw new Error("Geef minstens twee namen, gescheiden door komma's.");
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) throw new Error("Elke naam mag maar één keer voorkomen.");
  return names;
}

export function sqlNewTrip(token, names, makeId = () => `p${randomBytes(4).toString("hex")}`) {
  const rows = names.map((name, i) => `((SELECT id FROM trip WHERE token = ${sqlString(token)}), ${sqlString(makeId())}, ${sqlString(name)}, ${i})`);
  return [
    `INSERT INTO trip (token) VALUES (${sqlString(token)});`,
    `INSERT INTO participant (trip_id, id, name, position) VALUES ${rows.join(", ")};`,
  ].join("\n");
}

export function sqlNewLink(token, tripId) {
  const where = tripId ? `id = ${Number(tripId)}` : "id = (SELECT MAX(id) FROM trip)";
  return `UPDATE trip SET token = ${sqlString(token)}, rev = rev + 1 WHERE ${where} RETURNING id;`;
}

export function tripLink(token, base = process.env.VAKANTIEZOEKER_URL) {
  return `${(base ?? "https://<jouw-worker>.workers.dev").replace(/\/$/, "")}/reis#r=${token}`;
}

function execute(sql, local) {
  const output = execFileSync("npx", ["--no-install", "wrangler", "d1", "execute", "vakantiezoeker", local ? "--local" : "--remote", "--json", "--command", sql], { encoding: "utf8" });
  return JSON.parse(output);
}

function main(args) {
  const local = args.includes("--local");
  const [command, value] = args.filter((arg) => arg !== "--local");
  const token = newToken();
  if (command === "nieuw") {
    execute(sqlNewTrip(token, parseNames(value)), local);
  } else if (command === "nieuwe-link") {
    const result = execute(sqlNewLink(token, value), local);
    if (!result.at(-1)?.results?.length) throw new Error("Geen reis gevonden.");
  } else {
    throw new Error("Gebruik: node scripts/trip.js nieuw \"Naam 1,Naam 2\" | nieuwe-link [reis-id] [--local]");
  }
  console.log(`Reislink: ${tripLink(token, local ? "http://localhost:8787" : undefined)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
