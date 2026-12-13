// Beheer van reizen in D1. Op de site zelf kun je geen reis aanmaken.
//
//   npm run reis:nieuw -- "Naam 1,Naam 2,Naam 3"   maakt een reis en toont de reislink
//   npm run reis:nieuwe-link -- [reis-id]           geeft een reis een nieuw token
//
// Voeg --local toe om de lokale database van `wrangler dev` te gebruiken.
// Zet VAKANTIEZOEKER_URL op het adres van de Worker voor een volledige link.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

export function nieuwToken() {
  return randomBytes(16).toString("base64url");
}

function sqlTekst(waarde) {
  return `'${String(waarde).replaceAll("'", "''")}'`;
}

export function namenUit(invoer) {
  const namen = String(invoer ?? "").split(",").map((naam) => naam.trim()).filter(Boolean);
  if (namen.length < 2) throw new Error("Geef minstens twee namen, gescheiden door komma's.");
  if (new Set(namen.map((naam) => naam.toLowerCase())).size !== namen.length) throw new Error("Elke naam mag maar één keer voorkomen.");
  return namen;
}

export function sqlNieuweReis(token, namen, id = () => `d${randomBytes(4).toString("hex")}`) {
  const deelnemers = namen.map((naam, i) => `((SELECT id FROM reis WHERE token = ${sqlTekst(token)}), ${sqlTekst(id())}, ${sqlTekst(naam)}, ${i})`);
  return [
    `INSERT INTO reis (token) VALUES (${sqlTekst(token)});`,
    `INSERT INTO deelnemer (reis_id, id, naam, volgorde) VALUES ${deelnemers.join(", ")};`,
  ].join("\n");
}

export function sqlNieuweLink(token, reisId) {
  const waar = reisId ? `id = ${Number(reisId)}` : "id = (SELECT MAX(id) FROM reis)";
  return `UPDATE reis SET token = ${sqlTekst(token)}, rev = rev + 1 WHERE ${waar} RETURNING id;`;
}

export function reislink(token, basis = process.env.VAKANTIEZOEKER_URL) {
  return `${(basis ?? "https://<jouw-worker>.workers.dev").replace(/\/$/, "")}/reis#r=${token}`;
}

function voerUit(sql, lokaal) {
  const uit = execFileSync("npx", ["--yes", "wrangler", "d1", "execute", "vakantiezoeker", lokaal ? "--local" : "--remote", "--json", "--command", sql], { encoding: "utf8" });
  return JSON.parse(uit);
}

function main(args) {
  const lokaal = args.includes("--local");
  const [opdracht, waarde] = args.filter((arg) => arg !== "--local");
  const token = nieuwToken();
  if (opdracht === "nieuw") {
    voerUit(sqlNieuweReis(token, namenUit(waarde)), lokaal);
  } else if (opdracht === "nieuwe-link") {
    const resultaat = voerUit(sqlNieuweLink(token, waarde), lokaal);
    if (!resultaat.at(-1)?.results?.length) throw new Error("Geen reis gevonden.");
  } else {
    throw new Error("Gebruik: node scripts/reis.mjs nieuw \"Naam 1,Naam 2\" | nieuwe-link [reis-id] [--local]");
  }
  console.log(`Reislink: ${reislink(token, lokaal ? "http://localhost:8787" : undefined)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
