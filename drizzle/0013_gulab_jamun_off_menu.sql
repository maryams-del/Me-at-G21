-- bake^m: gulab jamun is off the menu. Hide it (not delete) so past orders keep their items and it can come back.
UPDATE "bake_menu_items" SET "active" = false, "updated_at" = now()
WHERE lower("product") LIKE '%gulab jamun%' AND "deleted_at" IS NULL;
