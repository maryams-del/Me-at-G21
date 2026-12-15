-- bake^m: orders placed on the website wait for approval; payments read from STC Pay text messages.
CREATE TABLE IF NOT EXISTS "bake_web_orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "status" text DEFAULT 'pending' NOT NULL,
  "payment" text DEFAULT 'unpaid' NOT NULL,
  "customer" text NOT NULL,
  "house_enc" text,
  "location_enc" text,
  "due" text,
  "lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "total_minor" bigint NOT NULL,
  "price_tbc" boolean DEFAULT false NOT NULL,
  "currency" text DEFAULT 'SAR' NOT NULL,
  "notes" text,
  "order_id" uuid REFERENCES "bake_orders"("id") ON DELETE set null,
  "paid_at" timestamp with time zone,
  "ip_hash" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bake_web_orders_owner_idx" ON "bake_web_orders" ("owner_id","status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bake_payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "amount_minor" bigint,
  "currency" text DEFAULT 'SAR' NOT NULL,
  "sender" text,
  "text_enc" text,
  "status" text DEFAULT 'new' NOT NULL,
  "web_order_id" uuid REFERENCES "bake_web_orders"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bake_payments_owner_idx" ON "bake_payments" ("owner_id","status");
