CREATE TABLE `line_broadcasts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(256) NOT NULL,
	`message` text NOT NULL,
	`imageUrl` text,
	`targetType` enum('all','specific','level') NOT NULL DEFAULT 'all',
	`targetFilter` json,
	`sentCount` int NOT NULL DEFAULT 0,
	`failedCount` int NOT NULL DEFAULT 0,
	`status` enum('draft','sending','sent','failed') NOT NULL DEFAULT 'draft',
	`sentAt` timestamp,
	`sentBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `line_broadcasts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `lineUserId` varchar(128);--> statement-breakpoint
ALTER TABLE `users` ADD `lineDisplayName` varchar(128);--> statement-breakpoint
ALTER TABLE `users` ADD `linePictureUrl` text;--> statement-breakpoint
ALTER TABLE `users` ADD `lineLinkedAt` timestamp;--> statement-breakpoint
CREATE INDEX `lineBroadcasts_status_idx` ON `line_broadcasts` (`status`);--> statement-breakpoint
CREATE INDEX `lineBroadcasts_createdAt_idx` ON `line_broadcasts` (`createdAt`);