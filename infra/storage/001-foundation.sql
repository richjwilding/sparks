CREATE TABLE IF NOT EXISTS documents (
 kind text NOT NULL,
 owner text NOT NULL DEFAULT '',
 key text NOT NULL,
 data jsonb NOT NULL,
 sequence bigint GENERATED ALWAYS AS IDENTITY,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (kind,owner,key)
);
CREATE UNIQUE INDEX IF NOT EXISTS revision_ids ON documents(key) WHERE kind='revision';
CREATE INDEX IF NOT EXISTS private_records ON documents(kind,owner,(data->>'artefact'),sequence);
CREATE UNIQUE INDEX IF NOT EXISTS turn_requests ON documents(owner,(data->>'requestId')) WHERE kind='turn';
CREATE UNIQUE INDEX IF NOT EXISTS one_active_turn_per_artefact ON documents(owner,(data->>'artefact')) WHERE kind='turn' AND data->>'status' IN ('queued','running');
CREATE TABLE IF NOT EXISTS migrations(version integer PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
