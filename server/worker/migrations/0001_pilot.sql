CREATE TABLE installations (
  id TEXT PRIMARY KEY,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE invites (
  code_hash TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  redeemed_by TEXT
);
CREATE TABLE measurements (
  installation TEXT NOT NULL REFERENCES installations(id),
  id TEXT NOT NULL,
  region TEXT NOT NULL,
  cell TEXT NOT NULL,
  source TEXT NOT NULL,
  provider TEXT NOT NULL,
  kind TEXT NOT NULL,
  day TEXT NOT NULL,
  lat REAL,
  lon REAL,
  median_ms INTEGER,
  p95_ms INTEGER,
  failure_rate REAL,
  phone_model TEXT,
  track TEXT,
  track_step INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (installation, id),
  UNIQUE (installation, cell, source, provider, day)
);
CREATE INDEX measurements_region ON measurements(region, day);
CREATE INDEX measurements_expiry ON measurements(day);
CREATE TABLE daily_usage (
  installation TEXT NOT NULL,
  day TEXT NOT NULL,
  used INTEGER NOT NULL,
  PRIMARY KEY (installation, day)
);
CREATE TABLE dirty_regions (region TEXT PRIMARY KEY);
CREATE TABLE snapshots (
  region TEXT PRIMARY KEY,
  payload TEXT NOT NULL
);
-- Charge only accepted observations. These checks and the insert are atomic.
CREATE TRIGGER measurement_budget BEFORE INSERT ON measurements
WHEN NOT EXISTS (SELECT 1 FROM installations WHERE id=NEW.installation AND revoked=0)
  OR COALESCE((SELECT used FROM daily_usage WHERE installation=NEW.installation AND day=date('now')),0)>=240
  OR COALESCE((SELECT used FROM daily_usage WHERE installation='*' AND day=date('now')),0)>=2400
BEGIN
  SELECT RAISE(IGNORE);
END;
CREATE TRIGGER measurement_accepted AFTER INSERT ON measurements BEGIN
  INSERT INTO daily_usage VALUES (NEW.installation,date('now'),1)
    ON CONFLICT(installation,day) DO UPDATE SET used=used+1;
  INSERT INTO daily_usage VALUES ('*',date('now'),1)
    ON CONFLICT(installation,day) DO UPDATE SET used=used+1;
  INSERT OR IGNORE INTO dirty_regions VALUES (NEW.region);
END;
