-- Lock down project_orders.
-- Run this in the Supabase SQL Editor.
--
-- Before: open policies let the browser read or insert orders directly
-- (the live database had "Allow authenticated read all", "Allow public insert"
-- and "Allow all insert"; older setups had "Allow public order insert/update/select").
-- After: the browser cannot touch this table directly. All reads and writes go
-- through the Next.js API routes, which use the service role key (that key
-- ignores RLS, so the website keeps working).

-- Remove every policy on project_orders, whatever its name.
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT schemaname, policyname FROM pg_policies WHERE tablename = 'project_orders'
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.project_orders', p.policyname, p.schemaname);
  END LOOP;
END $$;

ALTER TABLE project_orders ENABLE ROW LEVEL SECURITY;

-- Check the result: this should return no rows.
-- SELECT schemaname, policyname FROM pg_policies WHERE tablename = 'project_orders';
