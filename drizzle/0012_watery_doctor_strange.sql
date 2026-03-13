CREATE TABLE `line_push_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`event` varchar(64) NOT NULL,
	`lineUserId` varchar(128),
	`userId` int,
	`message` text,
	`status` enum('sent','failed','disabled') NOT NULL,
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `line_push_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `linePushLogs_event_idx` ON `line_push_logs` (`event`);--> statement-breakpoint
CREATE INDEX `linePushLogs_status_idx` ON `line_push_logs` (`status`);--> statement-breakpoint
CREATE INDEX `linePushLogs_createdAt_idx` ON `line_push_logs` (`createdAt`);--> statement-breakpoint
CREATE INDEX `linePushLogs_userId_idx` ON `line_push_logs` (`userId`);