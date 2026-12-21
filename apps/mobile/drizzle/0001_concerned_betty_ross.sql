CREATE TABLE `user_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL,
	`display_name` text NOT NULL,
	`goal` text NOT NULL,
	`height_cm` real NOT NULL,
	`current_weight_kg` real NOT NULL,
	`target_weight_kg` real NOT NULL,
	`experience_level` text NOT NULL,
	`weekly_target_days` integer NOT NULL,
	`session_duration_min` integer NOT NULL,
	`equipment` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_user_profiles_sync_status` ON `user_profiles` (`sync_status`,`updated_at`);