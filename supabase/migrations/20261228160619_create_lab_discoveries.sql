/*
# Create lab_discoveries table (single-tenant, no auth)

1. New Tables
- `lab_discoveries`
  - `id` (uuid, primary key, auto-generated)
  - `body_id` (text, not null, unique) — identifier of the discovered celestial body in the black-hole lab (e.g. "sgr", "m87", "bhs")
  - `discovered_at` (timestamptz, default now) — when the body was first selected

2. Security
- Enable RLS on `lab_discoveries`.
- Grant SELECT, INSERT, DELETE to `anon` + `authenticated` so the Data API can reach the table.
- Allow anon + authenticated full CRUD because the app has no sign-in and discoveries are intentionally shared/local-device data (single-tenant, no-auth app).

3. Notes
- `body_id` is unique so re-discovering a body upserts rather than duplicating.
- No auth flow exists in this app, so policies target `anon, authenticated` with `USING (true)` / `WITH CHECK (true)` — documented as intentional for this single-tenant, no-sign-in app.
*/

CREATE TABLE IF NOT EXISTS lab_discoveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body_id text NOT NULL UNIQUE,
  discovered_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE lab_discoveries ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON lab_discoveries TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_lab_discoveries" ON lab_discoveries;
CREATE POLICY "anon_select_lab_discoveries" ON lab_discoveries FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_lab_discoveries" ON lab_discoveries;
CREATE POLICY "anon_insert_lab_discoveries" ON lab_discoveries FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_lab_discoveries" ON lab_discoveries;
CREATE POLICY "anon_update_lab_discoveries" ON lab_discoveries FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_lab_discoveries" ON lab_discoveries;
CREATE POLICY "anon_delete_lab_discoveries" ON lab_discoveries FOR DELETE
TO anon, authenticated USING (true);
