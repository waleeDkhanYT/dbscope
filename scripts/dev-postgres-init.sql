-- Sample schema for manual testing of dbscope Postgres introspection.
-- Local hosts are blocked by default; set ALLOW_PRIVATE_HOSTS_FOR_DEV=true in .env.local (never in production).

CREATE SCHEMA IF NOT EXISTS app;

CREATE TYPE app.order_status AS ENUM ('pending', 'paid', 'shipped', 'cancelled');
CREATE DOMAIN app.positive_cents AS integer CHECK (VALUE >= 0);

CREATE TABLE app.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE app.customers IS 'Customer directory';
COMMENT ON COLUMN app.customers.email IS 'Unique customer email address';

CREATE TABLE app.orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES app.customers(id) ON DELETE CASCADE ON UPDATE NO ACTION,
  status app.order_status NOT NULL DEFAULT 'pending',
  total_cents app.positive_cents NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_customer_created ON app.orders (customer_id, created_at DESC);
CREATE INDEX idx_orders_open_status ON app.orders (status) WHERE status <> 'cancelled';

ALTER TABLE app.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY orders_select_all ON app.orders FOR SELECT USING (true);

CREATE OR REPLACE FUNCTION app.touch_order_fn()
RETURNS trigger AS $$
BEGIN
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_orders_touch
BEFORE UPDATE ON app.orders
FOR EACH ROW
EXECUTE FUNCTION app.touch_order_fn();

CREATE VIEW app.recent_orders AS
SELECT id, customer_id, status, total_cents, created_at
FROM app.orders;
