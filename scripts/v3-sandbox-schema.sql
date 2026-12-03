-- ONLY for the isolated local sandbox. No legacy tables, FKs or production DDL.
CREATE TABLE IF NOT EXISTS v3_public_state (
  id integer PRIMARY KEY CHECK (id=1),
  document jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS v3_sandbox_accounts (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  is_admin boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS v3_sandbox_sessions (
  sid varchar NOT NULL PRIMARY KEY,
  sess json NOT NULL,
  expire timestamp(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS v3_sandbox_sessions_expire ON v3_sandbox_sessions(expire);
