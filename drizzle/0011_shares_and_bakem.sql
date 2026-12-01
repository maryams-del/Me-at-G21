-- Shares (part-ownership with a monthly rent) and bake^m (menu, grocery runs with receipts, orders).
CREATE TABLE IF NOT EXISTS "investments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "currency" text DEFAULT 'SAR' NOT NULL,
  "total_cost_minor" bigint NOT NULL,
  "monthly_rent_minor" bigint NOT NULL,
  "target_monthly_minor" bigint,
  "payouts_start" date NOT NULL,
  "planned_monthly_minor" bigint,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investments_owner_idx" ON "investments" ("owner_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "investment_contributions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "investment_id" uuid NOT NULL REFERENCES "investments"("id") ON DELETE cascade,
  "on_date" date NOT NULL,
  "amount_minor" bigint NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "voided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "investment_contrib_inv_idx" ON "investment_contributions" ("investment_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bake_menu_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "product" text NOT NULL,
  "variant" text,
  "price_minor" bigint,
  "match_words" text,
  "sort" integer DEFAULT 0 NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bake_menu_owner_idx" ON "bake_menu_items" ("owner_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bake_purchases" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "on_date" date NOT NULL,
  "store" text,
  "total_minor" bigint NOT NULL,
  "currency" text DEFAULT 'SAR' NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bake_purchases_owner_idx" ON "bake_purchases" ("owner_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bake_purchase_files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "purchase_id" uuid NOT NULL REFERENCES "bake_purchases"("id") ON DELETE cascade,
  "storage_key" text NOT NULL,
  "filename" text NOT NULL,
  "content_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "sha256" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bake_purchase_files_purchase_idx" ON "bake_purchase_files" ("purchase_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bake_orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "on_date" date NOT NULL,
  "customer" text,
  "lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "amount_minor" bigint NOT NULL,
  "currency" text DEFAULT 'SAR' NOT NULL,
  "raw_message" text,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bake_orders_owner_idx" ON "bake_orders" ("owner_id");
