-- The first user of the instance becomes administrator. It runs inside the INSERT's own
-- transaction, so two simultaneous sign-ups cannot both end up as administrators or none.
CREATE TRIGGER `user_first_is_admin` AFTER INSERT ON `user`
WHEN (SELECT count(*) FROM `user` WHERE `role` = 'admin') = 0
BEGIN
  UPDATE `user` SET `role` = 'admin' WHERE `id` = NEW.`id`;
END;
