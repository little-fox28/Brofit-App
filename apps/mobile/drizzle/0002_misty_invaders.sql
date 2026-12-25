CREATE TABLE `inbody_records` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL,
	`measured_at` integer NOT NULL,
	`weight_kg` real NOT NULL,
	`skeletal_muscle_mass_kg` real,
	`body_fat_percentage` real,
	`body_fat_mass_kg` real,
	`visceral_fat_level` integer,
	`bmr_kcal` integer,
	`inbody_score` integer,
	`bmi` real,
	`waist_hip_ratio` real,
	`recommended_calorie_kcal` integer,
	`fat_control_kg` real,
	`muscle_control_kg` real,
	`device_model` text
);
--> statement-breakpoint
CREATE INDEX `idx_inbody_records_measured_at` ON `inbody_records` (`measured_at`);--> statement-breakpoint
CREATE INDEX `idx_inbody_records_sync_status` ON `inbody_records` (`sync_status`,`updated_at`);--> statement-breakpoint
ALTER TABLE `user_profiles` ADD `weight_updated_at` integer;