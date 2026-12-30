CREATE TABLE `display_pairing` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`secret_hash` text NOT NULL,
	`user_agent` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`invalidated_at` integer,
	`confirmed_at` integer,
	`confirmed_by` text,
	`room_id` text,
	`label` text,
	`delivered_at` integer,
	`display_id` text,
	FOREIGN KEY (`confirmed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`room_id`) REFERENCES `room`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`display_id`) REFERENCES `display`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `display_pairing_secret_idx` ON `display_pairing` (`secret_hash`);--> statement-breakpoint
CREATE INDEX `display_pairing_code_idx` ON `display_pairing` (`code_hash`);