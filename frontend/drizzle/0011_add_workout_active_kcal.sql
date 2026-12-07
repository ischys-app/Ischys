ALTER TABLE `workouts` ADD `active_kcal` real;--> statement-breakpoint
ALTER TABLE `workouts` ADD `kcal_estimated` integer DEFAULT 0 NOT NULL;
