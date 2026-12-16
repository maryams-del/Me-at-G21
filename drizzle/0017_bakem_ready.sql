-- bake^m: the owner marks an order ready (packed) before the driver takes it.
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "ready_at" timestamp with time zone;
