CREATE TABLE `roll` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`user_id` text NOT NULL,
	`character_id` text,
	`hidden` integer DEFAULT false NOT NULL,
	`revealed` integer DEFAULT false NOT NULL,
	`request_id` text NOT NULL,
	`data` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `room`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`character_id`) REFERENCES `character`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `roll_room_id_idx` ON `roll` (`room_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `roll_request_idx` ON `roll` (`user_id`,`request_id`);