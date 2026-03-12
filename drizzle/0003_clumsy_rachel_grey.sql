ALTER TABLE `users` ADD `memberNo` varchar(16);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_memberNo_unique` UNIQUE(`memberNo`);