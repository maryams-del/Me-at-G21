ALTER TABLE "bake_web_orders" ADD COLUMN IF NOT EXISTS "phone_enc" text;--> statement-breakpoint
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "phone_enc" text;
