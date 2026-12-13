// API van de beslisflow. De Worker draait alleen voor /api/*; al het andere
// komt rechtstreeks uit de static assets (zie wrangler.jsonc en .assetsignore).
//
// Elke aanvraag draagt het reistoken als "Authorization: Bearer <token>".
// Het token staat in het fragment van de reislink en komt dus niet in logs.

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer",
};

const SLEUTEL = /^[a-z][a-z0-9-]{0,40}$/;
const CAMPING = /^[a-z0-9][a-z0-9-]{0,80}$/;
const MAX_WAARDE = 8 * 1024;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: HEADERS });
}

function fout(status, bericht) {
  return json({ fout: bericht }, status);
}

async function leesBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function zoekReis(db, request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  return db.prepare("SELECT id, rev FROM reis WHERE token = ?").bind(token).first();
}

export async function staat(db, reisId) {
  const [reis, deelnemers, instellingen, oordelen] = await db.batch([
    db.prepare("SELECT rev FROM reis WHERE id = ?").bind(reisId),
    db.prepare("SELECT id, naam FROM deelnemer WHERE reis_id = ? ORDER BY volgorde").bind(reisId),
    db.prepare("SELECT sleutel, waarde, door FROM instelling WHERE reis_id = ?").bind(reisId),
    db.prepare("SELECT deelnemer_id AS deelnemer, camping_id AS camping, soort FROM oordeel WHERE reis_id = ? ORDER BY tijd").bind(reisId),
  ]);
  const inst = {};
  for (const rij of instellingen.results) inst[rij.sleutel] = { waarde: JSON.parse(rij.waarde), door: rij.door };
  return {
    rev: reis.results[0].rev,
    deelnemers: deelnemers.results,
    instellingen: inst,
    oordelen: oordelen.results,
  };
}

async function isDeelnemer(db, reisId, id) {
  if (typeof id !== "string") return false;
  const rij = await db.prepare("SELECT 1 AS ja FROM deelnemer WHERE reis_id = ? AND id = ?").bind(reisId, id).first();
  return Boolean(rij);
}

async function isGeboekt(db, reisId) {
  const rij = await db.prepare("SELECT 1 AS ja FROM instelling WHERE reis_id = ? AND sleutel = 'geboekt'").bind(reisId).first();
  return Boolean(rij);
}

function verhoogRev(db, reisId) {
  return db.prepare("UPDATE reis SET rev = rev + 1 WHERE id = ? RETURNING rev").bind(reisId);
}

async function zetInstelling(db, reisId, body) {
  const { sleutel, waarde, door } = body ?? {};
  if (typeof sleutel !== "string" || !SLEUTEL.test(sleutel)) return fout(400, "ongeldige sleutel");
  if (!(await isDeelnemer(db, reisId, door))) return fout(400, "onbekende deelnemer");
  const tekst = JSON.stringify(waarde ?? null);
  if (tekst.length > MAX_WAARDE) return fout(413, "waarde te groot");
  const schrijf = waarde === null || waarde === undefined
    ? db.prepare("DELETE FROM instelling WHERE reis_id = ? AND sleutel = ?").bind(reisId, sleutel)
    : db.prepare(
      `INSERT INTO instelling (reis_id, sleutel, waarde, door) VALUES (?, ?, ?, ?)
       ON CONFLICT (reis_id, sleutel) DO UPDATE SET waarde = excluded.waarde, door = excluded.door, tijd = datetime('now')`,
    ).bind(reisId, sleutel, tekst, door);
  const [, rev] = await db.batch([schrijf, verhoogRev(db, reisId)]);
  return json({ rev: rev.results[0].rev });
}

async function zetOordeel(db, reisId, body) {
  const { deelnemer, camping, soort } = body ?? {};
  if (!(await isDeelnemer(db, reisId, deelnemer))) return fout(400, "onbekende deelnemer");
  if (typeof camping !== "string" || !CAMPING.test(camping)) return fout(400, "ongeldige camping");
  if (soort !== "like" && soort !== "nee" && soort !== null) return fout(400, "ongeldig oordeel");
  const schrijf = soort === null
    ? db.prepare("DELETE FROM oordeel WHERE reis_id = ? AND deelnemer_id = ? AND camping_id = ?").bind(reisId, deelnemer, camping)
    : db.prepare(
      `INSERT INTO oordeel (reis_id, deelnemer_id, camping_id, soort) VALUES (?, ?, ?, ?)
       ON CONFLICT (reis_id, deelnemer_id, camping_id) DO UPDATE SET soort = excluded.soort, tijd = datetime('now')`,
    ).bind(reisId, deelnemer, camping, soort);
  const [, rev] = await db.batch([schrijf, verhoogRev(db, reisId)]);
  return json({ rev: rev.results[0].rev });
}

export async function handle(request, env) {
  const { pathname } = new URL(request.url);
  const db = env.DB;
  const reis = await zoekReis(db, request);
  if (!reis) return fout(404, "onbekende reis");

  if (request.method === "GET" && pathname === "/api/reis/rev") return json({ rev: reis.rev });
  if (request.method === "GET" && pathname === "/api/reis") return json(await staat(db, reis.id));

  if (request.method === "PUT") {
    const routes = { "/api/reis/instelling": zetInstelling, "/api/reis/oordeel": zetOordeel };
    const route = routes[pathname];
    if (!route) return fout(404, "onbekende route");
    const body = await leesBody(request);
    // Na het boeken is de reis alleen-lezen; alleen "geboekt" zelf kan nog terug.
    if (await isGeboekt(db, reis.id) && !(route === zetInstelling && body?.sleutel === "geboekt")) {
      return fout(409, "deze reis is geboekt");
    }
    return route(db, reis.id, body);
  }
  return fout(404, "onbekende route");
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      console.error(error);
      return fout(500, "serverfout");
    }
  },
};
