-- Quotes with 50% deposit + 50% on delivery.
-- Run this in the Supabase SQL Editor.
--
-- Flow (quotes.status):
--   sent          -> admin sent the quote, customer can pay the 50% deposit
--   deposit_paid  -> deposit received, work in progress
--   balance_due   -> admin marked the project complete, customer can pay the last 50%
--   paid          -> fully paid
--   cancelled     -> replaced by a newer quote
--
-- The browser never reads this table directly: customers open their quote
-- through a secret link (access_token) handled by the Next.js API routes.

CREATE TABLE IF NOT EXISTS quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES project_orders(id) ON DELETE CASCADE,
  access_token text NOT NULL UNIQUE,
  total_amount numeric(10,2) NOT NULL CHECK (total_amount > 0),
  deposit_amount numeric(10,2) NOT NULL CHECK (deposit_amount > 0),
  balance_amount numeric(10,2) NOT NULL CHECK (balance_amount >= 0),
  currency text NOT NULL DEFAULT 'USD',
  scope text,
  delivery_days integer CHECK (delivery_days IS NULL OR delivery_days > 0),
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'sent'
    CHECK (status IN ('sent', 'deposit_paid', 'balance_due', 'paid', 'cancelled')),
  deposit_session_id text,
  deposit_paid_at timestamptz,
  balance_session_id text,
  balance_paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quotes_order_id_idx ON quotes(order_id);

ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: only the server (service role key) can use this table.

-- Check: should return the new table with 0 rows.
-- SELECT count(*) FROM quotes;
