CREATE TABLE `pack_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`packageIds` json NOT NULL,
	`status` enum('pending','processing','completed','rejected','cancelled') NOT NULL DEFAULT 'pending',
	`note` text,
	`adminNote` text,
	`processedBy` int,
	`processedAt` timestamp,
	`resultShipmentId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `pack_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `package_boxes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`packageId` int NOT NULL,
	`boxNumber` int NOT NULL DEFAULT 1,
	`length` float,
	`width` float,
	`height` float,
	`weight` float,
	`cbm` float,
	`remark` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `package_boxes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `packRequests_userId_idx` ON `pack_requests` (`userId`);--> statement-breakpoint
CREATE INDEX `packRequests_status_idx` ON `pack_requests` (`status`);--> statement-breakpoint
CREATE INDEX `packRequests_createdAt_idx` ON `pack_requests` (`createdAt`);--> statement-breakpoint
CREATE INDEX `packageBoxes_packageId_idx` ON `package_boxes` (`packageId`);