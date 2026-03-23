CREATE TYPE "public"."bank_transfer_status" AS ENUM('pending', 'reviewing', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."broadcast_status" AS ENUM('draft', 'sending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."broadcast_target_type" AS ENUM('all', 'specific', 'level');--> statement-breakpoint
CREATE TYPE "public"."invoice_allowance_status" AS ENUM('issued', 'voided', 'error');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('issued', 'voided', 'allowance', 'error');--> statement-breakpoint
CREATE TYPE "public"."line_push_log_status" AS ENUM('sent', 'failed', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('credit_card', 'atm', 'cvs_code', 'barcode', 'transfer');--> statement-breakpoint
CREATE TYPE "public"."payment_related_type" AS ENUM('shipment', 'wallet_topup', 'furniture');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'paid', 'failed', 'refunded', 'expired');--> statement-breakpoint
CREATE TYPE "public"."referral_reward_status" AS ENUM('pending', 'credited', 'expired');--> statement-breakpoint
CREATE TYPE "public"."referral_reward_type" AS ENUM('signup', 'first_shipment', 'shipment');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TABLE "activity_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"action" varchar(128) NOT NULL,
	"targetId" varchar(64),
	"details" text,
	"userId" integer NOT NULL,
	"userEmail" varchar(320) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_role_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"roleId" integer NOT NULL,
	"assignedBy" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(64) NOT NULL,
	"description" text,
	"permissions" json NOT NULL,
	"isSystem" boolean DEFAULT false NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "admin_roles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "bank_transfers" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"paymentId" integer,
	"amount" numeric(12, 2) NOT NULL,
	"bankName" varchar(64),
	"accountLast5" varchar(10),
	"transferDate" timestamp,
	"receiptImageUrl" text,
	"status" "bank_transfer_status" DEFAULT 'pending' NOT NULL,
	"reviewedBy" integer,
	"reviewedAt" timestamp,
	"rejectReason" text,
	"note" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calculation_quotes" (
	"id" serial PRIMARY KEY NOT NULL,
	"calculationResult" json,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comment_likes" (
	"id" serial PRIMARY KEY NOT NULL,
	"commentId" integer NOT NULL,
	"userId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" serial PRIMARY KEY NOT NULL,
	"content" text NOT NULL,
	"userId" integer NOT NULL,
	"noteId" integer,
	"newsId" integer,
	"parentId" integer,
	"likeCount" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_otps" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" varchar(320) NOT NULL,
	"otp" varchar(6) NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"used" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "faqs" (
	"id" serial PRIMARY KEY NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"category" varchar(64),
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "furniture_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"factoryName" varchar(256) NOT NULL,
	"productName" varchar(256) NOT NULL,
	"productUrl" text,
	"quantity" integer NOT NULL,
	"priceRMB" real NOT NULL,
	"serviceFeeRMB" real NOT NULL,
	"exchangeRate" real NOT NULL,
	"serviceFeeRate" real NOT NULL,
	"totalAmountTWD" integer NOT NULL,
	"status" varchar(32) DEFAULT 'PENDING' NOT NULL,
	"note" text,
	"adminRemark" text,
	"refImageUrl" text,
	"invoiceUrl" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoice_allowances" (
	"id" serial PRIMARY KEY NOT NULL,
	"invoiceId" integer NOT NULL,
	"invoiceNumber" varchar(20) NOT NULL,
	"allowanceNumber" varchar(20),
	"amount" numeric(12, 2) NOT NULL,
	"reason" text,
	"status" "invoice_allowance_status" DEFAULT 'issued' NOT NULL,
	"amegoResponse" json,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderId" varchar(64) NOT NULL,
	"userId" integer,
	"shipmentId" integer,
	"invoiceNumber" varchar(20),
	"invoiceDate" timestamp,
	"randomNumber" varchar(10),
	"buyerIdentifier" varchar(20) DEFAULT '0000000000' NOT NULL,
	"buyerName" varchar(128) DEFAULT '消費者' NOT NULL,
	"buyerEmail" varchar(320),
	"carrierType" varchar(20),
	"carrierId" varchar(128),
	"npoban" varchar(20),
	"salesAmount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"taxAmount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"totalAmount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"items" json,
	"status" "invoice_status" DEFAULT 'issued' NOT NULL,
	"amegoResponse" json,
	"errorMessage" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_orderId_unique" UNIQUE("orderId")
);
--> statement-breakpoint
CREATE TABLE "line_broadcasts" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" varchar(256) NOT NULL,
	"message" text NOT NULL,
	"imageUrl" text,
	"targetType" "broadcast_target_type" DEFAULT 'all' NOT NULL,
	"targetFilter" json,
	"sentCount" integer DEFAULT 0 NOT NULL,
	"failedCount" integer DEFAULT 0 NOT NULL,
	"status" "broadcast_status" DEFAULT 'draft' NOT NULL,
	"sentAt" timestamp,
	"sentBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "line_push_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"event" varchar(64) NOT NULL,
	"lineUserId" varchar(128),
	"userId" integer,
	"message" text,
	"status" "line_push_log_status" NOT NULL,
	"errorMessage" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_levels" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(64) NOT NULL,
	"code" varchar(32) NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"color" varchar(16) DEFAULT '#6B7280' NOT NULL,
	"icon" varchar(16) DEFAULT '⭐' NOT NULL,
	"minShipments" integer DEFAULT 0 NOT NULL,
	"minSpending" numeric(12, 2) DEFAULT '0' NOT NULL,
	"discountRate" numeric(5, 2) DEFAULT '0' NOT NULL,
	"pointsMultiplier" numeric(5, 2) DEFAULT '1.00' NOT NULL,
	"freeInsurance" boolean DEFAULT false NOT NULL,
	"prioritySupport" boolean DEFAULT false NOT NULL,
	"description" text,
	"benefits" json,
	"isDefault" boolean DEFAULT false NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "member_levels_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "news" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" varchar(256) NOT NULL,
	"content" text NOT NULL,
	"category" varchar(32) DEFAULT 'GENERAL' NOT NULL,
	"isImportant" boolean DEFAULT false NOT NULL,
	"isPublished" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_likes" (
	"id" serial PRIMARY KEY NOT NULL,
	"noteId" integer NOT NULL,
	"userId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"title" varchar(256) NOT NULL,
	"message" text NOT NULL,
	"type" varchar(32) NOT NULL,
	"isRead" boolean DEFAULT false NOT NULL,
	"link" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "package_boxes" (
	"id" serial PRIMARY KEY NOT NULL,
	"packageId" integer NOT NULL,
	"boxNumber" integer DEFAULT 1 NOT NULL,
	"length" real,
	"width" real,
	"height" real,
	"weight" real,
	"cbm" real,
	"type" varchar(32) DEFAULT 'general' NOT NULL,
	"remark" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "packages" (
	"id" serial PRIMARY KEY NOT NULL,
	"trackingNumber" varchar(128) NOT NULL,
	"productName" varchar(256) NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"note" text,
	"productUrl" text,
	"modelNumber" varchar(128),
	"spec" text,
	"productImages" json,
	"warehouseImages" json,
	"warehouseThumbnails" json,
	"status" varchar(32) DEFAULT 'PENDING' NOT NULL,
	"arrivedBoxesJson" json,
	"totalCalculatedFee" real,
	"warehouseRemark" text,
	"claimProof" text,
	"exceptionStatus" varchar(32),
	"exceptionNote" text,
	"userId" integer NOT NULL,
	"shipmentId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "packages_trackingNumber_unique" UNIQUE("trackingNumber")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"merchantTradeNo" varchar(64) NOT NULL,
	"userId" integer NOT NULL,
	"relatedType" "payment_related_type" NOT NULL,
	"relatedId" integer,
	"amount" numeric(12, 2) NOT NULL,
	"paymentMethod" "payment_method" NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"ecpayTradeNo" varchar(64),
	"paymentDate" timestamp,
	"expireDate" timestamp,
	"bankCode" varchar(10),
	"vAccount" varchar(20),
	"paymentNo" varchar(20),
	"barcode1" varchar(20),
	"barcode2" varchar(20),
	"barcode3" varchar(20),
	"refundAmount" numeric(12, 2),
	"ecpayResponse" json,
	"errorMessage" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payments_merchantTradeNo_unique" UNIQUE("merchantTradeNo")
);
--> statement-breakpoint
CREATE TABLE "recipients" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"name" varchar(128) NOT NULL,
	"phone" varchar(32) NOT NULL,
	"address" text NOT NULL,
	"idNumber" varchar(32),
	"isDefault" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referral_rewards" (
	"id" serial PRIMARY KEY NOT NULL,
	"referrerId" integer NOT NULL,
	"referredId" integer NOT NULL,
	"rewardType" "referral_reward_type" NOT NULL,
	"points" numeric(12, 2) DEFAULT '0' NOT NULL,
	"relatedShipmentId" integer,
	"status" "referral_reward_status" DEFAULT 'pending' NOT NULL,
	"creditedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_service_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(128) NOT NULL,
	"description" text,
	"price" real DEFAULT 0 NOT NULL,
	"unit" varchar(16) DEFAULT 'PIECE' NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" serial PRIMARY KEY NOT NULL,
	"shipmentNo" varchar(64),
	"recipientName" varchar(128) NOT NULL,
	"phone" varchar(32) NOT NULL,
	"shippingAddress" text NOT NULL,
	"idNumber" varchar(32) NOT NULL,
	"taxId" varchar(32),
	"invoiceTitle" varchar(128),
	"note" text,
	"adminNote" text,
	"additionalServices" json,
	"deliveryLocationRate" real,
	"deliveryLocationName" varchar(64),
	"status" varchar(32) DEFAULT 'AWAITING_REVIEW' NOT NULL,
	"totalCost" real,
	"totalWeight" real DEFAULT 0,
	"totalCbm" real DEFAULT 0,
	"totalCai" real DEFAULT 0,
	"packageCount" integer DEFAULT 0,
	"trackingNumberTW" varchar(128),
	"paymentProof" text,
	"paymentProofUploadedAt" timestamp,
	"carrierType" varchar(32) DEFAULT '專車派送',
	"carrierId" varchar(64),
	"loadingDate" timestamp,
	"feeAdjustNote" text,
	"originalFee" real,
	"returnReason" text,
	"invoiceNumber" varchar(64),
	"invoiceDate" timestamp,
	"invoiceRandomCode" varchar(16),
	"invoiceStatus" varchar(32),
	"productUrl" text,
	"shipmentProductImages" json,
	"paymentMethod" varchar(32),
	"pointsUsed" numeric(12, 2) DEFAULT '0',
	"pointsDiscount" numeric(12, 2) DEFAULT '0',
	"breakdownJson" json,
	"transactionId" integer,
	"userId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "shipments_shipmentNo_unique" UNIQUE("shipmentNo"),
	CONSTRAINT "shipments_transactionId_unique" UNIQUE("transactionId")
);
--> statement-breakpoint
CREATE TABLE "static_contents" (
	"id" serial PRIMARY KEY NOT NULL,
	"contentKey" varchar(128) NOT NULL,
	"title" varchar(256) NOT NULL,
	"content" text NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "static_contents_contentKey_unique" UNIQUE("contentKey")
);
--> statement-breakpoint
CREATE TABLE "system_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"settingKey" varchar(128) NOT NULL,
	"value" json,
	"category" varchar(64),
	"settingGroup" varchar(64),
	"settingType" varchar(32),
	"description" text,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "system_settings_settingKey_unique" UNIQUE("settingKey")
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"walletId" integer NOT NULL,
	"amount" real NOT NULL,
	"type" varchar(32) NOT NULL,
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"description" text,
	"relatedType" varchar(32),
	"relatedId" integer,
	"proofImage" text,
	"taxId" varchar(32),
	"invoiceTitle" varchar(128),
	"invoiceNumber" varchar(64),
	"invoiceDate" timestamp,
	"invoiceRandomCode" varchar(16),
	"invoiceStatus" varchar(32),
	"pointsChange" real DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer,
	"userName" varchar(128) NOT NULL,
	"userAvatar" text,
	"title" varchar(256) NOT NULL,
	"content" text NOT NULL,
	"images" json,
	"category" varchar(32) DEFAULT 'general' NOT NULL,
	"viewCount" integer DEFAULT 0 NOT NULL,
	"likeCount" integer DEFAULT 0 NOT NULL,
	"isPublished" boolean DEFAULT false NOT NULL,
	"isFeatured" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"openId" varchar(64) NOT NULL,
	"piggyId" varchar(64),
	"email" varchar(320),
	"passwordHash" text,
	"name" text,
	"avatar" text,
	"phone" varchar(32),
	"defaultAddress" text,
	"defaultTaxId" varchar(32),
	"defaultInvoiceTitle" varchar(128),
	"permissions" json,
	"isActive" boolean DEFAULT true NOT NULL,
	"loginMethod" varchar(64),
	"role" "role" DEFAULT 'user' NOT NULL,
	"level" varchar(16) DEFAULT 'NORMAL' NOT NULL,
	"memberNo" varchar(16),
	"referralCode" varchar(32),
	"referrerId" integer,
	"lineUserId" varchar(128),
	"lineDisplayName" varchar(128),
	"linePictureUrl" text,
	"lineLinkedAt" timestamp,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"emailVerifyToken" varchar(128),
	"emailVerifyExpiry" timestamp,
	"notificationPrefs" json,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"lastSignedIn" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_openId_unique" UNIQUE("openId"),
	CONSTRAINT "users_piggyId_unique" UNIQUE("piggyId"),
	CONSTRAINT "users_memberNo_unique" UNIQUE("memberNo"),
	CONSTRAINT "users_referralCode_unique" UNIQUE("referralCode")
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"balance" numeric(12, 2) DEFAULT '0' NOT NULL,
	"points" numeric(12, 2) DEFAULT '0' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "wallets_userId_unique" UNIQUE("userId")
);
--> statement-breakpoint
CREATE INDEX "activityLogs_userId_idx" ON "activity_logs" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "activityLogs_action_idx" ON "activity_logs" USING btree ("action");--> statement-breakpoint
CREATE INDEX "activityLogs_createdAt_idx" ON "activity_logs" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "adminRoleAssignments_userId_idx" ON "admin_role_assignments" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "adminRoleAssignments_roleId_idx" ON "admin_role_assignments" USING btree ("roleId");--> statement-breakpoint
CREATE UNIQUE INDEX "adminRoleAssignments_unique_idx" ON "admin_role_assignments" USING btree ("userId","roleId");--> statement-breakpoint
CREATE INDEX "bankTransfers_userId_idx" ON "bank_transfers" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "bankTransfers_status_idx" ON "bank_transfers" USING btree ("status");--> statement-breakpoint
CREATE INDEX "bankTransfers_paymentId_idx" ON "bank_transfers" USING btree ("paymentId");--> statement-breakpoint
CREATE UNIQUE INDEX "commentLikes_commentId_userId_idx" ON "comment_likes" USING btree ("commentId","userId");--> statement-breakpoint
CREATE INDEX "commentLikes_commentId_idx" ON "comment_likes" USING btree ("commentId");--> statement-breakpoint
CREATE INDEX "commentLikes_userId_idx" ON "comment_likes" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "comments_noteId_idx" ON "comments" USING btree ("noteId");--> statement-breakpoint
CREATE INDEX "comments_newsId_idx" ON "comments" USING btree ("newsId");--> statement-breakpoint
CREATE INDEX "comments_userId_idx" ON "comments" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "comments_parentId_idx" ON "comments" USING btree ("parentId");--> statement-breakpoint
CREATE INDEX "comments_createdAt_idx" ON "comments" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "emailOtps_email_idx" ON "email_otps" USING btree ("email");--> statement-breakpoint
CREATE INDEX "emailOtps_expiresAt_idx" ON "email_otps" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "faqs_category_idx" ON "faqs" USING btree ("category");--> statement-breakpoint
CREATE INDEX "furnitureOrders_userId_idx" ON "furniture_orders" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "furnitureOrders_status_idx" ON "furniture_orders" USING btree ("status");--> statement-breakpoint
CREATE INDEX "invoiceAllowances_invoiceId_idx" ON "invoice_allowances" USING btree ("invoiceId");--> statement-breakpoint
CREATE INDEX "invoices_userId_idx" ON "invoices" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "invoices_shipmentId_idx" ON "invoices" USING btree ("shipmentId");--> statement-breakpoint
CREATE INDEX "invoices_status_idx" ON "invoices" USING btree ("status");--> statement-breakpoint
CREATE INDEX "invoices_invoiceNumber_idx" ON "invoices" USING btree ("invoiceNumber");--> statement-breakpoint
CREATE INDEX "lineBroadcasts_status_idx" ON "line_broadcasts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "lineBroadcasts_createdAt_idx" ON "line_broadcasts" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "linePushLogs_event_idx" ON "line_push_logs" USING btree ("event");--> statement-breakpoint
CREATE INDEX "linePushLogs_status_idx" ON "line_push_logs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "linePushLogs_createdAt_idx" ON "line_push_logs" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "linePushLogs_userId_idx" ON "line_push_logs" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "memberLevels_sortOrder_idx" ON "member_levels" USING btree ("sortOrder");--> statement-breakpoint
CREATE INDEX "memberLevels_code_idx" ON "member_levels" USING btree ("code");--> statement-breakpoint
CREATE INDEX "news_createdAt_idx" ON "news" USING btree ("createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "noteLikes_noteId_userId_idx" ON "note_likes" USING btree ("noteId","userId");--> statement-breakpoint
CREATE INDEX "noteLikes_noteId_idx" ON "note_likes" USING btree ("noteId");--> statement-breakpoint
CREATE INDEX "noteLikes_userId_idx" ON "note_likes" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "notifications_userId_idx" ON "notifications" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "notifications_isRead_idx" ON "notifications" USING btree ("isRead");--> statement-breakpoint
CREATE INDEX "packageBoxes_packageId_idx" ON "package_boxes" USING btree ("packageId");--> statement-breakpoint
CREATE INDEX "packages_userId_idx" ON "packages" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "packages_shipmentId_idx" ON "packages" USING btree ("shipmentId");--> statement-breakpoint
CREATE INDEX "packages_status_idx" ON "packages" USING btree ("status","createdAt");--> statement-breakpoint
CREATE INDEX "packages_userId_status_idx" ON "packages" USING btree ("userId","status");--> statement-breakpoint
CREATE INDEX "payments_userId_idx" ON "payments" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "payments_status_idx" ON "payments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "payments_relatedType_idx" ON "payments" USING btree ("relatedType","relatedId");--> statement-breakpoint
CREATE INDEX "payments_merchantTradeNo_idx" ON "payments" USING btree ("merchantTradeNo");--> statement-breakpoint
CREATE INDEX "recipients_userId_idx" ON "recipients" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "referralRewards_referrerId_idx" ON "referral_rewards" USING btree ("referrerId");--> statement-breakpoint
CREATE INDEX "referralRewards_referredId_idx" ON "referral_rewards" USING btree ("referredId");--> statement-breakpoint
CREATE INDEX "shipments_userId_idx" ON "shipments" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "shipments_status_idx" ON "shipments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "shipments_userId_status_idx" ON "shipments" USING btree ("userId","status");--> statement-breakpoint
CREATE INDEX "shipments_createdAt_idx" ON "shipments" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "systemSettings_category_idx" ON "system_settings" USING btree ("category");--> statement-breakpoint
CREATE INDEX "transactions_walletId_idx" ON "transactions" USING btree ("walletId");--> statement-breakpoint
CREATE INDEX "transactions_status_idx" ON "transactions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "transactions_walletId_createdAt_idx" ON "transactions" USING btree ("walletId","createdAt");--> statement-breakpoint
CREATE INDEX "transactions_type_status_idx" ON "transactions" USING btree ("type","status");--> statement-breakpoint
CREATE INDEX "userNotes_isPublished_idx" ON "user_notes" USING btree ("isPublished","createdAt");--> statement-breakpoint
CREATE INDEX "userNotes_category_idx" ON "user_notes" USING btree ("category");--> statement-breakpoint
CREATE INDEX "users_createdAt_idx" ON "users" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "users_isActive_idx" ON "users" USING btree ("isActive","createdAt");