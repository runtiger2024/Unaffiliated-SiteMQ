ALTER TABLE `shipments` ADD `paymentMethod` varchar(32);--> statement-breakpoint
ALTER TABLE `shipments` ADD `pointsUsed` decimal(12,2) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `shipments` ADD `pointsDiscount` decimal(12,2) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `shipments` ADD `breakdownJson` json;