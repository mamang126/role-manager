-- Databases created before roles existed (phase 0) have users but no administrator, and
-- the first-user trigger only fires on INSERT. Promote the earliest account once, so the
-- next person to register is not the one who ends up as administrator.
UPDATE `user` SET `role` = 'admin'
WHERE `id` = (SELECT `id` FROM `user` ORDER BY `created_at`, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `user` WHERE `role` = 'admin');
