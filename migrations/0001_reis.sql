-- Eén reis, met deelnemers, gedeelde instellingen en oordelen per deelnemer.
-- Elke deelnemer schrijft alleen eigen oordelen; instellingen zijn per sleutel
-- "laatste schrijver wint". Elke schrijfactie verhoogt reis.rev.
CREATE TABLE reis (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  rev INTEGER NOT NULL DEFAULT 0,
  aangemaakt TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE deelnemer (
  reis_id INTEGER NOT NULL REFERENCES reis(id),
  id TEXT NOT NULL,
  naam TEXT NOT NULL,
  volgorde INTEGER NOT NULL,
  PRIMARY KEY (reis_id, id)
);

CREATE TABLE instelling (
  reis_id INTEGER NOT NULL REFERENCES reis(id),
  sleutel TEXT NOT NULL,
  waarde TEXT NOT NULL,
  door TEXT,
  tijd TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (reis_id, sleutel)
);

CREATE TABLE oordeel (
  reis_id INTEGER NOT NULL REFERENCES reis(id),
  deelnemer_id TEXT NOT NULL,
  camping_id TEXT NOT NULL,
  soort TEXT NOT NULL CHECK (soort IN ('like', 'nee')),
  tijd TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (reis_id, deelnemer_id, camping_id)
);
