-- Quote requests: customers choose a package and an optional budget range,
-- then the price is agreed with the team before any payment.
-- Run this in the Supabase SQL Editor.

ALTER TABLE project_orders
ADD COLUMN IF NOT EXISTS budget_range text;

-- New requests are saved with status = 'quote_requested'.
-- (The status column is plain text, so no constraint change is needed.)
