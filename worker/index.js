// API for the decision flow. The Worker only runs for /api/*; everything else
// is served straight from the static assets (see wrangler.jsonc and .assetsignore).
//
// Every request carries the trip token as "Authorization: Bearer <token>".
// The token lives in the fragment of the trip link, so it never reaches logs.

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer",
};

const SETTING_KEY = /^[a-z][a-z0-9-]{0,40}$/;
const CAMPING_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const MAX_VALUE_LENGTH = 8 * 1024;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: HEADERS });
}

function errorResponse(status, message) {
  return json({ error: message }, status);
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function findTrip(db, request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  return db.prepare("SELECT id, rev FROM trip WHERE token = ?").bind(token).first();
}

export async function tripState(db, tripId) {
  const [trip, participants, settings, verdicts] = await db.batch([
    db.prepare("SELECT rev FROM trip WHERE id = ?").bind(tripId),
    db.prepare("SELECT id, name FROM participant WHERE trip_id = ? ORDER BY position").bind(tripId),
    db.prepare("SELECT key, value, updated_by FROM setting WHERE trip_id = ?").bind(tripId),
    db.prepare("SELECT participant_id AS participant, camping_id AS camping, kind FROM verdict WHERE trip_id = ? ORDER BY updated_at").bind(tripId),
  ]);
  const settingsByKey = {};
  for (const row of settings.results) settingsByKey[row.key] = { value: JSON.parse(row.value), by: row.updated_by };
  return {
    rev: trip.results[0].rev,
    participants: participants.results,
    settings: settingsByKey,
    verdicts: verdicts.results,
  };
}

async function isParticipant(db, tripId, id) {
  if (typeof id !== "string") return false;
  const row = await db.prepare("SELECT 1 AS yes FROM participant WHERE trip_id = ? AND id = ?").bind(tripId, id).first();
  return Boolean(row);
}

async function isBooked(db, tripId) {
  const row = await db.prepare("SELECT 1 AS yes FROM setting WHERE trip_id = ? AND key = 'booked'").bind(tripId).first();
  return Boolean(row);
}

function bumpRev(db, tripId) {
  return db.prepare("UPDATE trip SET rev = rev + 1 WHERE id = ? RETURNING rev").bind(tripId);
}

async function putSetting(db, tripId, body) {
  const { key, value, by } = body ?? {};
  if (typeof key !== "string" || !SETTING_KEY.test(key)) return errorResponse(400, "ongeldige sleutel");
  if (!(await isParticipant(db, tripId, by))) return errorResponse(400, "onbekende deelnemer");
  const text = JSON.stringify(value ?? null);
  if (text.length > MAX_VALUE_LENGTH) return errorResponse(413, "waarde te groot");
  const write = value === null || value === undefined
    ? db.prepare("DELETE FROM setting WHERE trip_id = ? AND key = ?").bind(tripId, key)
    : db.prepare(
      `INSERT INTO setting (trip_id, key, value, updated_by) VALUES (?, ?, ?, ?)
       ON CONFLICT (trip_id, key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`,
    ).bind(tripId, key, text, by);
  const [, rev] = await db.batch([write, bumpRev(db, tripId)]);
  return json({ rev: rev.results[0].rev });
}

async function putVerdict(db, tripId, body) {
  const { participant, camping, kind } = body ?? {};
  if (!(await isParticipant(db, tripId, participant))) return errorResponse(400, "onbekende deelnemer");
  if (typeof camping !== "string" || !CAMPING_ID.test(camping)) return errorResponse(400, "ongeldige camping");
  if (kind !== "like" && kind !== "nope" && kind !== null) return errorResponse(400, "ongeldig oordeel");
  const write = kind === null
    ? db.prepare("DELETE FROM verdict WHERE trip_id = ? AND participant_id = ? AND camping_id = ?").bind(tripId, participant, camping)
    : db.prepare(
      `INSERT INTO verdict (trip_id, participant_id, camping_id, kind) VALUES (?, ?, ?, ?)
       ON CONFLICT (trip_id, participant_id, camping_id) DO UPDATE SET kind = excluded.kind, updated_at = datetime('now')`,
    ).bind(tripId, participant, camping, kind);
  const [, rev] = await db.batch([write, bumpRev(db, tripId)]);
  return json({ rev: rev.results[0].rev });
}

const WRITE_ROUTES = { "/api/trip/setting": putSetting, "/api/trip/verdict": putVerdict };

export async function handle(request, env) {
  const { pathname } = new URL(request.url);
  const db = env.DB;
  const trip = await findTrip(db, request);
  if (!trip) return errorResponse(404, "onbekende reis");

  if (request.method === "GET" && pathname === "/api/trip/rev") return json({ rev: trip.rev });
  if (request.method === "GET" && pathname === "/api/trip") return json(await tripState(db, trip.id));

  if (request.method === "PUT") {
    const route = WRITE_ROUTES[pathname];
    if (!route) return errorResponse(404, "onbekende route");
    const body = await readBody(request);
    // Once booked the trip is read-only; only "booked" itself can be undone.
    if (await isBooked(db, trip.id) && !(route === putSetting && body?.key === "booked")) {
      return errorResponse(409, "deze reis is geboekt");
    }
    return route(db, trip.id, body);
  }
  return errorResponse(404, "onbekende route");
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      console.error(error);
      return errorResponse(500, "serverfout");
    }
  },
};
