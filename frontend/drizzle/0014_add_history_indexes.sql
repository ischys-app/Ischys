CREATE INDEX `workouts_status_started_at` ON `workouts` (`status`,`started_at`);--> statement-breakpoint
CREATE INDEX `workout_exercises_workout_id` ON `workout_exercises` (`workout_id`);--> statement-breakpoint
CREATE INDEX `workout_exercises_exercise_id` ON `workout_exercises` (`exercise_id`);--> statement-breakpoint
CREATE INDEX `workout_sets_workout_exercise_id` ON `workout_sets` (`workout_exercise_id`);
