ALTER TABLE `scene` ADD `shown` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `scene_shown_idx` ON `scene` (`room_id`) WHERE "scene"."shown" = 1;