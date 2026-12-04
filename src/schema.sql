CREATE TABLE studies (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('RECEIVED','IN_REVIEW','APPROVED')),
  digest TEXT NOT NULL
);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY,
  study_id TEXT NOT NULL REFERENCES studies(id),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  meaning TEXT NOT NULL,
  timestamp TEXT NOT NULL
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_events
BEGIN SELECT RAISE(ABORT, 'Audit rows are append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events
BEGIN SELECT RAISE(ABORT, 'Audit rows are append-only'); END;
