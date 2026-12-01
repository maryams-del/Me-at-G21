-- bake^m is the site owner's own bakery: hide it from people who joined by invite (they start with the basic spaces).
UPDATE "users"
SET "settings" = "settings" || jsonb_build_object(
      'spaceOverrides',
      COALESCE("settings"->'spaceOverrides', '{}'::jsonb)
        || jsonb_build_object('/finance/bakem', COALESCE("settings"->'spaceOverrides'->'/finance/bakem', '{}'::jsonb) || '{"hidden": true}'::jsonb)
    ),
    "updated_at" = now()
WHERE "settings" ? 'routineTemplatesOff';
