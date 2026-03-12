CREATE TABLE `bank_transfers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`paymentId` int,
	`amount` decimal(12,2) NOT NULL,
	`bankName` varchar(64),
	`accountLast5` varchar(10),
	`transferDate` timestamp,
	`receiptImageUrl` text,
	`status` enum('pending','reviewing','approved','rejected') NOT NULL DEFAULT 'pending',
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`rejectReason` text,
	`note` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bank_transfers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoice_allowances` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoiceId` int NOT NULL,
	`invoiceNumber` varchar(20) NOT NULL,
	`allowanceNumber` varchar(20),
	`amount` decimal(12,2) NOT NULL,
	`reason` text,
	`status` enum('issued','voided','error') NOT NULL DEFAULT 'issued',
	`amegoResponse` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `invoice_allowances_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` varchar(64) NOT NULL,
	`userId` int,
	`shipmentId` int,
	`invoiceNumber` varchar(20),
	`invoiceDate` timestamp,
	`randomNumber` varchar(10),
	`buyerIdentifier` varchar(20) NOT NULL DEFAULT '0000000000',
	`buyerName` varchar(128) NOT NULL DEFAULT '消費者',
	`buyerEmail` varchar(320),
	`carrierType` varchar(20),
	`carrierId` varchar(128),
	`npoban` varchar(20),
	`salesAmount` decimal(12,2) NOT NULL DEFAULT '0',
	`taxAmount` decimal(12,2) NOT NULL DEFAULT '0',
	`totalAmount` decimal(12,2) NOT NULL DEFAULT '0',
	`items` json,
	`status` enum('issued','voided','allowance','error') NOT NULL DEFAULT 'issued',
	`amegoResponse` json,
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoices_orderId_unique` UNIQUE(`orderId`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`merchantTradeNo` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`relatedType` enum('shipment','wallet_topup','furniture') NOT NULL,
	`relatedId` int,
	`amount` decimal(12,2) NOT NULL,
	`paymentMethod` enum('credit_card','atm','cvs_code','barcode','transfer') NOT NULL,
	`status` enum('pending','paid','failed','refunded','expired') NOT NULL DEFAULT 'pending',
	`ecpayTradeNo` varchar(64),
	`paymentDate` timestamp,
	`expireDate` timestamp,
	`bankCode` varchar(10),
	`vAccount` varchar(20),
	`paymentNo` varchar(20),
	`barcode1` varchar(20),
	`barcode2` varchar(20),
	`barcode3` varchar(20),
	`refundAmount` decimal(12,2),
	`ecpayResponse` json,
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_merchantTradeNo_unique` UNIQUE(`merchantTradeNo`)
);
--> statement-breakpoint
CREATE TABLE `referral_rewards` (
	`id` int AUTO_INCREMENT NOT NULL,
	`referrerId` int NOT NULL,
	`referredId` int NOT NULL,
	`rewardType` enum('signup','first_shipment','shipment') NOT NULL,
	`points` decimal(12,2) NOT NULL DEFAULT '0',
	`relatedShipmentId` int,
	`status` enum('pending','credited','expired') NOT NULL DEFAULT 'pending',
	`creditedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `referral_rewards_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `bankTransfers_userId_idx` ON `bank_transfers` (`userId`);--> statement-breakpoint
CREATE INDEX `bankTransfers_status_idx` ON `bank_transfers` (`status`);--> statement-breakpoint
CREATE INDEX `bankTransfers_paymentId_idx` ON `bank_transfers` (`paymentId`);--> statement-breakpoint
CREATE INDEX `invoiceAllowances_invoiceId_idx` ON `invoice_allowances` (`invoiceId`);--> statement-breakpoint
CREATE INDEX `invoices_userId_idx` ON `invoices` (`userId`);--> statement-breakpoint
CREATE INDEX `invoices_shipmentId_idx` ON `invoices` (`shipmentId`);--> statement-breakpoint
CREATE INDEX `invoices_status_idx` ON `invoices` (`status`);--> statement-breakpoint
CREATE INDEX `invoices_invoiceNumber_idx` ON `invoices` (`invoiceNumber`);--> statement-breakpoint
CREATE INDEX `payments_userId_idx` ON `payments` (`userId`);--> statement-breakpoint
CREATE INDEX `payments_status_idx` ON `payments` (`status`);--> statement-breakpoint
CREATE INDEX `payments_relatedType_idx` ON `payments` (`relatedType`,`relatedId`);--> statement-breakpoint
CREATE INDEX `payments_merchantTradeNo_idx` ON `payments` (`merchantTradeNo`);--> statement-breakpoint
CREATE INDEX `referralRewards_referrerId_idx` ON `referral_rewards` (`referrerId`);--> statement-breakpoint
CREATE INDEX `referralRewards_referredId_idx` ON `referral_rewards` (`referredId`);