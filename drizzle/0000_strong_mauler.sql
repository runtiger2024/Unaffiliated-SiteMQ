CREATE TABLE `activity_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`action` varchar(128) NOT NULL,
	`targetId` varchar(64),
	`details` text,
	`userId` int NOT NULL,
	`userEmail` varchar(320) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `calculation_quotes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`calculationResult` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `calculation_quotes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `comment_likes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`commentId` int NOT NULL,
	`userId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `comment_likes_id` PRIMARY KEY(`id`),
	CONSTRAINT `commentLikes_commentId_userId_idx` UNIQUE(`commentId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `comments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`content` text NOT NULL,
	`userId` int NOT NULL,
	`noteId` int,
	`newsId` int,
	`parentId` int,
	`likeCount` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `comments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `faqs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`category` varchar(64),
	`sortOrder` int NOT NULL DEFAULT 0,
	`isActive` boolean NOT NULL DEFAULT true,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `faqs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `furniture_orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`factoryName` varchar(256) NOT NULL,
	`productName` varchar(256) NOT NULL,
	`productUrl` text,
	`quantity` int NOT NULL,
	`priceRMB` float NOT NULL,
	`serviceFeeRMB` float NOT NULL,
	`exchangeRate` float NOT NULL,
	`serviceFeeRate` float NOT NULL,
	`totalAmountTWD` int NOT NULL,
	`status` varchar(32) NOT NULL DEFAULT 'PENDING',
	`note` text,
	`adminRemark` text,
	`refImageUrl` text,
	`invoiceUrl` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `furniture_orders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `news` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(256) NOT NULL,
	`content` text NOT NULL,
	`category` varchar(32) NOT NULL DEFAULT 'GENERAL',
	`isImportant` boolean NOT NULL DEFAULT false,
	`isPublished` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `news_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `note_likes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`noteId` int NOT NULL,
	`userId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `note_likes_id` PRIMARY KEY(`id`),
	CONSTRAINT `noteLikes_noteId_userId_idx` UNIQUE(`noteId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(256) NOT NULL,
	`message` text NOT NULL,
	`type` varchar(32) NOT NULL,
	`isRead` boolean NOT NULL DEFAULT false,
	`link` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`trackingNumber` varchar(128) NOT NULL,
	`productName` varchar(256) NOT NULL,
	`quantity` int NOT NULL DEFAULT 1,
	`note` text,
	`productUrl` text,
	`modelNumber` varchar(128),
	`spec` text,
	`productImages` json,
	`warehouseImages` json,
	`warehouseThumbnails` json,
	`status` varchar(32) NOT NULL DEFAULT 'PENDING',
	`arrivedBoxesJson` json,
	`totalCalculatedFee` float,
	`warehouseRemark` text,
	`claimProof` text,
	`exceptionStatus` varchar(32),
	`exceptionNote` text,
	`userId` int NOT NULL,
	`shipmentId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `packages_id` PRIMARY KEY(`id`),
	CONSTRAINT `packages_trackingNumber_unique` UNIQUE(`trackingNumber`)
);
--> statement-breakpoint
CREATE TABLE `recipients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(128) NOT NULL,
	`phone` varchar(32) NOT NULL,
	`address` text NOT NULL,
	`idNumber` varchar(32),
	`isDefault` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recipients_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `shipment_service_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(128) NOT NULL,
	`description` text,
	`price` float NOT NULL DEFAULT 0,
	`unit` varchar(16) NOT NULL DEFAULT 'PIECE',
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `shipment_service_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`shipmentNo` varchar(64),
	`recipientName` varchar(128) NOT NULL,
	`phone` varchar(32) NOT NULL,
	`shippingAddress` text NOT NULL,
	`idNumber` varchar(32) NOT NULL,
	`taxId` varchar(32),
	`invoiceTitle` varchar(128),
	`note` text,
	`adminNote` text,
	`additionalServices` json,
	`deliveryLocationRate` float,
	`deliveryLocationName` varchar(64),
	`status` varchar(32) NOT NULL DEFAULT 'AWAITING_REVIEW',
	`totalCost` float,
	`totalWeight` float DEFAULT 0,
	`totalCbm` float DEFAULT 0,
	`totalCai` float DEFAULT 0,
	`packageCount` int DEFAULT 0,
	`trackingNumberTW` varchar(128),
	`paymentProof` text,
	`carrierType` varchar(32) DEFAULT '專車派送',
	`carrierId` varchar(64),
	`loadingDate` timestamp,
	`returnReason` text,
	`invoiceNumber` varchar(64),
	`invoiceDate` timestamp,
	`invoiceRandomCode` varchar(16),
	`invoiceStatus` varchar(32),
	`productUrl` text,
	`shipmentProductImages` json,
	`transactionId` int,
	`userId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `shipments_id` PRIMARY KEY(`id`),
	CONSTRAINT `shipments_shipmentNo_unique` UNIQUE(`shipmentNo`),
	CONSTRAINT `shipments_transactionId_unique` UNIQUE(`transactionId`)
);
--> statement-breakpoint
CREATE TABLE `static_contents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`contentKey` varchar(128) NOT NULL,
	`title` varchar(256) NOT NULL,
	`content` text NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `static_contents_id` PRIMARY KEY(`id`),
	CONSTRAINT `static_contents_contentKey_unique` UNIQUE(`contentKey`)
);
--> statement-breakpoint
CREATE TABLE `system_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`settingKey` varchar(128) NOT NULL,
	`value` json,
	`category` varchar(64),
	`settingGroup` varchar(64),
	`settingType` varchar(32),
	`description` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `system_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `system_settings_settingKey_unique` UNIQUE(`settingKey`)
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`walletId` int NOT NULL,
	`amount` float NOT NULL,
	`type` varchar(32) NOT NULL,
	`status` varchar(32) NOT NULL,
	`description` text,
	`proofImage` text,
	`taxId` varchar(32),
	`invoiceTitle` varchar(128),
	`invoiceNumber` varchar(64),
	`invoiceDate` timestamp,
	`invoiceRandomCode` varchar(16),
	`invoiceStatus` varchar(32),
	`pointsChange` float NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `transactions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`userName` varchar(128) NOT NULL,
	`userAvatar` text,
	`title` varchar(256) NOT NULL,
	`content` text NOT NULL,
	`images` json,
	`category` varchar(32) NOT NULL DEFAULT 'general',
	`viewCount` int NOT NULL DEFAULT 0,
	`likeCount` int NOT NULL DEFAULT 0,
	`isPublished` boolean NOT NULL DEFAULT false,
	`isFeatured` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`piggyId` varchar(64),
	`email` varchar(320),
	`name` text,
	`avatar` text,
	`phone` varchar(32),
	`defaultAddress` text,
	`defaultTaxId` varchar(32),
	`defaultInvoiceTitle` varchar(128),
	`permissions` json,
	`isActive` boolean NOT NULL DEFAULT true,
	`loginMethod` varchar(64),
	`role` enum('user','admin') NOT NULL DEFAULT 'user',
	`level` varchar(16) NOT NULL DEFAULT 'NORMAL',
	`referralCode` varchar(32),
	`referrerId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_openId_unique` UNIQUE(`openId`),
	CONSTRAINT `users_piggyId_unique` UNIQUE(`piggyId`),
	CONSTRAINT `users_referralCode_unique` UNIQUE(`referralCode`)
);
--> statement-breakpoint
CREATE TABLE `wallets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`balance` decimal(12,2) NOT NULL DEFAULT '0',
	`points` decimal(12,2) NOT NULL DEFAULT '0',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `wallets_id` PRIMARY KEY(`id`),
	CONSTRAINT `wallets_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE INDEX `activityLogs_userId_idx` ON `activity_logs` (`userId`);--> statement-breakpoint
CREATE INDEX `activityLogs_action_idx` ON `activity_logs` (`action`);--> statement-breakpoint
CREATE INDEX `activityLogs_createdAt_idx` ON `activity_logs` (`createdAt`);--> statement-breakpoint
CREATE INDEX `commentLikes_commentId_idx` ON `comment_likes` (`commentId`);--> statement-breakpoint
CREATE INDEX `commentLikes_userId_idx` ON `comment_likes` (`userId`);--> statement-breakpoint
CREATE INDEX `comments_noteId_idx` ON `comments` (`noteId`);--> statement-breakpoint
CREATE INDEX `comments_newsId_idx` ON `comments` (`newsId`);--> statement-breakpoint
CREATE INDEX `comments_userId_idx` ON `comments` (`userId`);--> statement-breakpoint
CREATE INDEX `comments_parentId_idx` ON `comments` (`parentId`);--> statement-breakpoint
CREATE INDEX `comments_createdAt_idx` ON `comments` (`createdAt`);--> statement-breakpoint
CREATE INDEX `faqs_category_idx` ON `faqs` (`category`);--> statement-breakpoint
CREATE INDEX `furnitureOrders_userId_idx` ON `furniture_orders` (`userId`);--> statement-breakpoint
CREATE INDEX `furnitureOrders_status_idx` ON `furniture_orders` (`status`);--> statement-breakpoint
CREATE INDEX `news_createdAt_idx` ON `news` (`createdAt`);--> statement-breakpoint
CREATE INDEX `noteLikes_noteId_idx` ON `note_likes` (`noteId`);--> statement-breakpoint
CREATE INDEX `noteLikes_userId_idx` ON `note_likes` (`userId`);--> statement-breakpoint
CREATE INDEX `notifications_userId_idx` ON `notifications` (`userId`);--> statement-breakpoint
CREATE INDEX `notifications_isRead_idx` ON `notifications` (`isRead`);--> statement-breakpoint
CREATE INDEX `packages_userId_idx` ON `packages` (`userId`);--> statement-breakpoint
CREATE INDEX `packages_shipmentId_idx` ON `packages` (`shipmentId`);--> statement-breakpoint
CREATE INDEX `packages_status_idx` ON `packages` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `packages_userId_status_idx` ON `packages` (`userId`,`status`);--> statement-breakpoint
CREATE INDEX `recipients_userId_idx` ON `recipients` (`userId`);--> statement-breakpoint
CREATE INDEX `shipments_userId_idx` ON `shipments` (`userId`);--> statement-breakpoint
CREATE INDEX `shipments_status_idx` ON `shipments` (`status`);--> statement-breakpoint
CREATE INDEX `shipments_userId_status_idx` ON `shipments` (`userId`,`status`);--> statement-breakpoint
CREATE INDEX `shipments_createdAt_idx` ON `shipments` (`createdAt`);--> statement-breakpoint
CREATE INDEX `systemSettings_category_idx` ON `system_settings` (`category`);--> statement-breakpoint
CREATE INDEX `transactions_walletId_idx` ON `transactions` (`walletId`);--> statement-breakpoint
CREATE INDEX `transactions_status_idx` ON `transactions` (`status`);--> statement-breakpoint
CREATE INDEX `transactions_walletId_createdAt_idx` ON `transactions` (`walletId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `transactions_type_status_idx` ON `transactions` (`type`,`status`);--> statement-breakpoint
CREATE INDEX `userNotes_isPublished_idx` ON `user_notes` (`isPublished`,`createdAt`);--> statement-breakpoint
CREATE INDEX `userNotes_category_idx` ON `user_notes` (`category`);--> statement-breakpoint
CREATE INDEX `users_createdAt_idx` ON `users` (`createdAt`);--> statement-breakpoint
CREATE INDEX `users_isActive_idx` ON `users` (`isActive`,`createdAt`);