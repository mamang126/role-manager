CREATE TABLE `character` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`room_id` text,
	`system_id` text NOT NULL,
	`schema_version` integer NOT NULL,
	`status` text NOT NULL,
	`data` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`room_id`) REFERENCES `room`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `character_owner_id_idx` ON `character` (`owner_id`);--> statement-breakpoint
CREATE INDEX `character_room_id_idx` ON `character` (`room_id`);--> statement-breakpoint
CREATE TABLE `character_change` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`character_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`previous_data` text NOT NULL,
	`revision` integer NOT NULL,
	`undone` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`character_id`) REFERENCES `character`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `character_change_character_id_idx` ON `character_change` (`character_id`);