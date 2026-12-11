-- Lock down project_orders.
-- Run this in the Supabase SQL Editor.
--
-- Before: anyone with the public (anon) key could read every order (emails,
-- project descriptions) and edit any order, e.g. set status = 'paid'.
-- After: the browser cannot touch this table directly. All reads and writes go
-- through the Next.js API routes, which use the service role key (that key
-- ignores RLS, so the website keeps working).

ALTER TABLE project_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public order insert" ON project_orders;
DROP POLICY IF EXISTS "Allow public order update" ON project_orders;
DROP POLICY IF EXISTS "Allow public order select" ON project_orders;

-- Check the result: this should return no rows for project_orders.
-- SELECT policyname, roles, cmd FROM pg_policies WHERE tablename = 'project_orders';
