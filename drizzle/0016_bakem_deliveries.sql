-- bake^m deliveries: each order carries its delivery details, and the driver ticks them off.
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "house_enc" text;
--> statement-breakpoint
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "location_enc" text;
--> statement-breakpoint
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "due_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "payment" text DEFAULT 'unpaid' NOT NULL;
--> statement-breakpoint
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "delivered_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "cash_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "bake_web_orders" ADD COLUMN IF NOT EXISTS "due_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "bake_web_orders" ADD COLUMN IF NOT EXISTS "pickup" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "bake_orders" ADD COLUMN IF NOT EXISTS "pickup" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- Orders approved from the website so far: copy house, location and payment across (same encryption).
UPDATE "bake_orders" o SET "house_enc" = w."house_enc", "location_enc" = w."location_enc", "payment" = w."payment"
FROM "bake_web_orders" w WHERE w."order_id" = o."id" AND o."house_enc" IS NULL AND o."location_enc" IS NULL;
--> statement-breakpoint
-- Orders made before today don't need delivering any more.
UPDATE "bake_orders" SET "delivered_at" = "created_at" WHERE "delivered_at" IS NULL AND "on_date" < (now() AT TIME ZONE 'Asia/Riyadh')::date;
--> statement-breakpoint
-- The driver: Hisham, if exactly one account has that name in its email. The owner can change this on the bake^m page.
UPDATE "users" o SET "settings" = o."settings" || jsonb_build_object('bakemDriverEmail', h."email"), "updated_at" = now()
FROM (SELECT lower("email") AS "email" FROM "users" WHERE "email" ILIKE '%hisham%') h
WHERE (SELECT count(*) FROM "users" WHERE "email" ILIKE '%hisham%') = 1
  AND o."settings"->'invitedEmails' ? h."email" AND NOT (o."settings" ? 'bakemDriverEmail');
--> statement-breakpoint
-- …and pin Deliveries first on his Spaces page (at most three pins).
UPDATE "users" d SET "settings" = d."settings" || jsonb_build_object('spacesPins', jsonb_path_query_array(
    '["/deliveries"]'::jsonb || COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(d."settings"->'spacesPins') x WHERE x <> '"/deliveries"'::jsonb), '[]'::jsonb), '$[0 to 2]')),
  "updated_at" = now()
WHERE lower(d."email") IN (SELECT "settings"->>'bakemDriverEmail' FROM "users" WHERE "settings" ? 'bakemDriverEmail');
