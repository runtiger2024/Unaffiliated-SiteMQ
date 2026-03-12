CREATE TABLE `admin_role_assignments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`roleId` int NOT NULL,
	`assignedBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_role_assignments_id` PRIMARY KEY(`id`),
	CONSTRAINT `adminRoleAssignments_unique_idx` UNIQUE(`userId`,`roleId`)
);
--> statement-breakpoint
CREATE TABLE `admin_roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(64) NOT NULL,
	`description` text,
	`permissions` json NOT NULL,
	`isSystem` boolean NOT NULL DEFAULT false,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `admin_roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_roles_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `member_levels` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(64) NOT NULL,
	`code` varchar(32) NOT NULL,
	`sortOrder` int NOT NULL DEFAULT 0,
	`color` varchar(16) NOT NULL DEFAULT '#6B7280',
	`icon` varchar(16) NOT NULL DEFAULT '⭐',
	`minShipments` int NOT NULL DEFAULT 0,
	`minSpending` decimal(12,2) NOT NULL DEFAULT '0',
	`discountRate` decimal(5,2) NOT NULL DEFAULT '0',
	`pointsMultiplier` decimal(5,2) NOT NULL DEFAULT '1.00',
	`freeInsurance` boolean NOT NULL DEFAULT false,
	`prioritySupport` boolean NOT NULL DEFAULT false,
	`description` text,
	`benefits` json,
	`isDefault` boolean NOT NULL DEFAULT false,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `member_levels_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_levels_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE INDEX `adminRoleAssignments_userId_idx` ON `admin_role_assignments` (`userId`);--> statement-breakpoint
CREATE INDEX `adminRoleAssignments_roleId_idx` ON `admin_role_assignments` (`roleId`);--> statement-breakpoint
CREATE INDEX `memberLevels_sortOrder_idx` ON `member_levels` (`sortOrder`);--> statement-breakpoint
CREATE INDEX `memberLevels_code_idx` ON `member_levels` (`code`);