-- bake^m: accounts that paid for someone else's order, so the next payment from them is matched.
CREATE TABLE IF NOT EXISTS "bake_payers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "payer" text NOT NULL,
  "customer" text NOT NULL,
  "location_enc" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bake_payers_owner_idx" ON "bake_payers" ("owner_id");
