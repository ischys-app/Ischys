-- The catalog is seeded once, so a rename there reaches a file that already has
-- the catalog only through here. A row the user renamed is left alone.
UPDATE `exercises` SET `name` = 'Bulgarian Split Squat', `initials` = 'BS' WHERE `id` = 'a46d64e439a853ae9e329b83bc91278b' AND `is_custom` = 0 AND `name` = 'Split Squat with Dumbbells';
--> statement-breakpoint
UPDATE `exercises` SET `name` = 'Barbell Bulgarian Split Squat', `initials` = 'BB' WHERE `id` = '4b2c877b9875515c9ad402240b7f725f' AND `is_custom` = 0 AND `name` = 'One Leg Barbell Squat';
--> statement-breakpoint
UPDATE `exercises` SET `name` = 'Smith Machine Bulgarian Split Squat', `initials` = 'SM' WHERE `id` = '877a73b4caf15ae589810280c1d139e1' AND `is_custom` = 0 AND `name` = 'Smith Single-Leg Split Squat';
