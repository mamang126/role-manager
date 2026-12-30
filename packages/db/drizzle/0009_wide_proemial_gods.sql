CREATE TABLE `asset` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`mime_type` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`size_bytes` integer NOT NULL,
	`path` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `room`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`uploaded_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "asset_size_check" CHECK("asset"."width" > 0 AND "asset"."height" > 0 AND "asset"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE INDEX `asset_room_id_idx` ON `asset` (`room_id`);--> statement-breakpoint
CREATE TABLE `display` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`label` text NOT NULL,
	`credential_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer,
	`revoked_at` integer,
	FOREIGN KEY (`room_id`) REFERENCES `room`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `display_room_id_idx` ON `display` (`room_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `display_credential_idx` ON `display` (`credential_hash`);--> statement-breakpoint
CREATE TABLE `drawing` (
	`id` text PRIMARY KEY NOT NULL,
	`scene_id` text NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`color` text NOT NULL,
	`thickness` real NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`scene_id`) REFERENCES `scene`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "drawing_thickness_check" CHECK("drawing"."thickness" > 0)
);
--> statement-breakpoint
CREATE INDEX `drawing_scene_id_idx` ON `drawing` (`scene_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `scene` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`map_asset_id` text,
	`grid_size` real DEFAULT 1 NOT NULL,
	`grid_offset_x` real DEFAULT 0 NOT NULL,
	`grid_offset_y` real DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `room`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`map_asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "scene_grid_check" CHECK("scene"."grid_size" > 0)
);
--> statement-breakpoint
CREATE INDEX `scene_room_id_idx` ON `scene` (`room_id`,`position`);--> statement-breakpoint
CREATE TABLE `token` (
	`id` text PRIMARY KEY NOT NULL,
	`scene_id` text NOT NULL,
	`x` real NOT NULL,
	`y` real NOT NULL,
	`width` real NOT NULL,
	`height` real NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`character_id` text,
	`asset_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`scene_id`) REFERENCES `scene`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`character_id`) REFERENCES `character`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "token_size_check" CHECK("token"."width" > 0 AND "token"."height" > 0)
);
--> statement-breakpoint
CREATE INDEX `token_scene_id_idx` ON `token` (`scene_id`);