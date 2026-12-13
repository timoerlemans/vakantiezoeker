-- One trip, with its participants, shared settings and verdicts per participant.
-- Each participant only writes their own verdicts; settings are "last writer
-- wins" per key. Every write increments trip.rev.
CREATE TABLE trip (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  rev INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE participant (
  trip_id INTEGER NOT NULL REFERENCES trip(id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (trip_id, id)
);

CREATE TABLE setting (
  trip_id INTEGER NOT NULL REFERENCES trip(id),
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (trip_id, key)
);

CREATE TABLE verdict (
  trip_id INTEGER NOT NULL REFERENCES trip(id),
  participant_id TEXT NOT NULL,
  camping_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('like', 'nope')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (trip_id, participant_id, camping_id)
);
