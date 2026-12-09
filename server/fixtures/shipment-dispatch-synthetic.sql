-- SYNTHETIC ONLY: schema dispatch_router_synthetic on owned PG17.9 / dispatch_synthetic.
-- Selected real application schema; never a migration or public/production object.
CREATE TYPE "bank_transfer_status" AS ENUM('pending', 'reviewing', 'approved', 'rejected');

CREATE TYPE "invoice_status" AS ENUM('issued', 'voided', 'allowance', 'error');

CREATE TYPE "payment_method" AS ENUM('credit_card', 'atm', 'cvs_code', 'barcode', 'transfer', 'newebpay_credit', 'newebpay_vacc', 'newebpay_cvs', 'sinopac_credit', 'sinopac_vacc');

CREATE TYPE "payment_related_type" AS ENUM('shipment', 'wallet_topup', 'furniture');

CREATE TYPE "payment_status" AS ENUM('pending', 'paid', 'failed', 'refunded', 'expired');

CREATE TYPE "role" AS ENUM('user', 'admin');

CREATE TABLE "activity_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"action" varchar(128) NOT NULL,
	"targetId" varchar(512),
	"details" text,
	"userId" integer NOT NULL,
	"userEmail" varchar(320) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);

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

CREATE TABLE "notification_outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"notificationId" integer NOT NULL,
	"userId" integer NOT NULL,
	"lineUserId" varchar(128) NOT NULL,
	"event" varchar(64) NOT NULL,
	"message" text NOT NULL,
	"actionUrl" text,
	"status" varchar(16) DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"availableAt" timestamp DEFAULT now() NOT NULL,
	"lockedAt" timestamp,
	"sentAt" timestamp,
	"lastError" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"title" varchar(256) NOT NULL,
	"message" text NOT NULL,
	"type" varchar(32) NOT NULL,
	"isRead" boolean DEFAULT false NOT NULL,
	"link" text,
	"memberHiddenAt" timestamp with time zone,
	"memberHideOperationId" uuid,
	"memberUndoUntil" timestamp with time zone,
	"memberVisibilityRevision" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "v402_notifications_visibility_check" CHECK ("notifications"."memberVisibilityRevision" >= 0 AND (("notifications"."memberHiddenAt" IS NULL AND "notifications"."memberHideOperationId" IS NULL AND "notifications"."memberUndoUntil" IS NULL) OR ("notifications"."memberHiddenAt" IS NOT NULL AND "notifications"."memberHideOperationId" IS NOT NULL AND "notifications"."memberUndoUntil" IS NOT NULL)))
);

CREATE TABLE "payment_proof_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"shipmentId" integer,
	"mallPaymentId" integer,
	"bankTransferId" integer,
	"eventType" varchar(24) NOT NULL,
	"proofUrl" text,
	"originalSubmittedAt" timestamp with time zone,
	"reasonCode" varchar(32),
	"customerReason" varchar(500),
	"actorUserId" integer,
	"operationKey" varchar(128) NOT NULL,
	"requestHash" varchar(64) NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "v402_proof_target_check" CHECK (num_nonnulls("payment_proof_events"."shipmentId", "payment_proof_events"."mallPaymentId", "payment_proof_events"."bankTransferId") = 1 AND "payment_proof_events"."requestHash" ~ '^[a-f0-9]{64}$' AND "payment_proof_events"."eventType" IN ('SUBMITTED','REVIEW_STARTED','REJECTED','APPROVED','LEGACY_CAPTURE')),
	CONSTRAINT "v402_proof_type_check" CHECK (("payment_proof_events"."eventType" <> 'SUBMITTED' OR ("payment_proof_events"."proofUrl" IS NOT NULL AND "payment_proof_events"."proofUrl" ~ '^https://' AND "payment_proof_events"."originalSubmittedAt" IS NOT NULL)) AND ("payment_proof_events"."eventType" <> 'REJECTED' OR ("payment_proof_events"."reasonCode" IS NOT NULL AND "payment_proof_events"."customerReason" IS NOT NULL AND "payment_proof_events"."reasonCode" IN ('UNREADABLE','DETAIL_MISMATCH','AMOUNT_MISMATCH','ACCOUNT_MISMATCH','OTHER') AND length(trim("payment_proof_events"."customerReason")) BETWEEN 1 AND 500)))
);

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
	"newebpayTradeNo" varchar(64),
	"newebpayResponse" json,
	"sinopacPayToken" varchar(128),
	"sinopacResponse" json,
	"paymentGateway" varchar(32) DEFAULT 'ecpay',
	"frontendOrigin" varchar(255),
	"errorMessage" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payments_merchantTradeNo_unique" UNIQUE("merchantTradeNo")
);

CREATE TABLE "shipment_status_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"shipmentId" integer NOT NULL,
	"userId" integer NOT NULL,
	"previousStatus" varchar(32),
	"status" varchar(32) NOT NULL,
	"source" varchar(32) NOT NULL,
	"actorUserId" integer,
	"reason" text,
	"metadata" json,
	"dedupeKey" varchar(128),
	"shipmentRevision" integer,
	"action" varchar(32),
	"createdAt" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "shipments" (
	"id" serial PRIMARY KEY NOT NULL,
	"shipmentNo" varchar(64),
	"numberScheme" varchar(32),
	"taipeiBusinessDate" varchar(10),
	"dailySequence" integer,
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
	"revision" integer DEFAULT 1 NOT NULL,
	"deliveredAt" timestamp with time zone,
	"completedAt" timestamp with time zone,
	"completedBy" integer,
	"completedByRole" varchar(16),
	"completionRequestKey" varchar(128),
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
	"containerDate" timestamp,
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
	"paymentSurcharge" numeric(12, 2) DEFAULT '0',
	"breakdownJson" json,
	"transactionId" integer,
	"appRequestKey" varchar(128),
	"userId" integer NOT NULL,
	"disclaimerAgreedAt" timestamp,
	"warehouseId" integer,
	"sourceOrderId" integer,
	"sourceOrderItemId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "shipments_shipmentNo_unique" UNIQUE("shipmentNo"),
	CONSTRAINT "shipments_transactionId_unique" UNIQUE("transactionId"),
	CONSTRAINT "shipments_revision_check" CHECK ("shipments"."revision" > 0),
	CONSTRAINT "shipments_completion_check" CHECK (("shipments"."completedAt" IS NULL AND "shipments"."completedBy" IS NULL AND "shipments"."completedByRole" IS NULL AND "shipments"."completionRequestKey" IS NULL) OR ("shipments"."completedAt" IS NOT NULL AND "shipments"."completedBy" IS NOT NULL AND "shipments"."completedByRole" IS NOT NULL AND "shipments"."completedByRole" IN ('MEMBER','STAFF') AND "shipments"."completionRequestKey" IS NOT NULL AND "shipments"."status" = 'DELIVERED' AND "shipments"."deliveredAt" IS NOT NULL AND "shipments"."completedAt" >= "shipments"."deliveredAt")),
	CONSTRAINT "shipments_mall_source_check" CHECK ("shipments"."sourceOrderItemId" IS NULL OR ("shipments"."sourceOrderId" IS NOT NULL AND "shipments"."warehouseId" IS NOT NULL))
);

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
	"passwordResetToken" varchar(128),
	"passwordResetExpiry" timestamp,
	"notificationPrefs" json,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"lastSignedIn" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_openId_unique" UNIQUE("openId"),
	CONSTRAINT "users_piggyId_unique" UNIQUE("piggyId"),
	CONSTRAINT "users_memberNo_unique" UNIQUE("memberNo"),
	CONSTRAINT "users_referralCode_unique" UNIQUE("referralCode")
);

CREATE INDEX "v402_activity_target_action_idx" ON "activity_logs" USING btree ("targetId","action","createdAt","id");

CREATE INDEX "activityLogs_userId_idx" ON "activity_logs" USING btree ("userId");

CREATE INDEX "activityLogs_action_idx" ON "activity_logs" USING btree ("action");

CREATE INDEX "activityLogs_createdAt_idx" ON "activity_logs" USING btree ("createdAt");

CREATE INDEX "bankTransfers_userId_idx" ON "bank_transfers" USING btree ("userId");

CREATE INDEX "bankTransfers_status_idx" ON "bank_transfers" USING btree ("status");

CREATE INDEX "bankTransfers_paymentId_idx" ON "bank_transfers" USING btree ("paymentId");

CREATE INDEX "invoices_userId_idx" ON "invoices" USING btree ("userId");

CREATE INDEX "invoices_shipmentId_idx" ON "invoices" USING btree ("shipmentId");

CREATE INDEX "invoices_status_idx" ON "invoices" USING btree ("status");

CREATE INDEX "invoices_invoiceNumber_idx" ON "invoices" USING btree ("invoiceNumber");

CREATE INDEX "notificationOutbox_status_availableAt_idx" ON "notification_outbox" USING btree ("status","availableAt");

CREATE INDEX "notificationOutbox_userId_createdAt_idx" ON "notification_outbox" USING btree ("userId","createdAt");

CREATE UNIQUE INDEX "notificationOutbox_notificationId_unique" ON "notification_outbox" USING btree ("notificationId");

CREATE INDEX "v402_notifications_visible_idx" ON "notifications" USING btree ("userId","createdAt" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "notifications"."memberHiddenAt" IS NULL;

CREATE INDEX "notifications_userId_idx" ON "notifications" USING btree ("userId");

CREATE INDEX "notifications_isRead_idx" ON "notifications" USING btree ("isRead");

CREATE UNIQUE INDEX "v402_proof_shipment_key_unique" ON "payment_proof_events" USING btree ("shipmentId","operationKey") WHERE "payment_proof_events"."shipmentId" IS NOT NULL;

CREATE UNIQUE INDEX "v402_proof_mall_key_unique" ON "payment_proof_events" USING btree ("mallPaymentId","operationKey") WHERE "payment_proof_events"."mallPaymentId" IS NOT NULL;

CREATE UNIQUE INDEX "v402_proof_transfer_key_unique" ON "payment_proof_events" USING btree ("bankTransferId","operationKey") WHERE "payment_proof_events"."bankTransferId" IS NOT NULL;

CREATE INDEX "v402_proof_shipment_history_idx" ON "payment_proof_events" USING btree ("shipmentId","createdAt","id");

CREATE INDEX "v402_proof_mall_history_idx" ON "payment_proof_events" USING btree ("mallPaymentId","createdAt","id");

CREATE INDEX "v402_proof_transfer_history_idx" ON "payment_proof_events" USING btree ("bankTransferId","createdAt","id");

CREATE INDEX "payments_userId_idx" ON "payments" USING btree ("userId");

CREATE INDEX "payments_status_idx" ON "payments" USING btree ("status");

CREATE INDEX "payments_relatedType_idx" ON "payments" USING btree ("relatedType","relatedId");

CREATE INDEX "payments_merchantTradeNo_idx" ON "payments" USING btree ("merchantTradeNo");

CREATE UNIQUE INDEX "shipmentStatusEvents_shipment_dedupe_unique" ON "shipment_status_events" USING btree ("shipmentId","dedupeKey");

CREATE INDEX "shipmentStatusEvents_shipmentId_createdAt_idx" ON "shipment_status_events" USING btree ("shipmentId","createdAt");

CREATE INDEX "shipmentStatusEvents_userId_createdAt_idx" ON "shipment_status_events" USING btree ("userId","createdAt");

CREATE INDEX "shipments_completion_idx" ON "shipments" USING btree ("userId","completedAt");

CREATE INDEX "shipments_userId_idx" ON "shipments" USING btree ("userId");

CREATE INDEX "shipments_status_idx" ON "shipments" USING btree ("status");

CREATE INDEX "shipments_userId_status_idx" ON "shipments" USING btree ("userId","status");

CREATE INDEX "shipments_createdAt_idx" ON "shipments" USING btree ("createdAt");

CREATE UNIQUE INDEX "shipments_taipeiBusinessDate_dailySequence_unique" ON "shipments" USING btree ("taipeiBusinessDate","dailySequence");

CREATE UNIQUE INDEX "shipments_userId_appRequestKey_unique" ON "shipments" USING btree ("userId","appRequestKey");

CREATE INDEX "shipments_warehouseId_status_idx" ON "shipments" USING btree ("warehouseId","status");

CREATE INDEX "shipments_sourceOrderId_idx" ON "shipments" USING btree ("sourceOrderId");

CREATE INDEX "systemSettings_category_idx" ON "system_settings" USING btree ("category");

CREATE INDEX "users_createdAt_idx" ON "users" USING btree ("createdAt");

CREATE INDEX "users_isActive_idx" ON "users" USING btree ("isActive","createdAt");
ALTER TABLE "users" ADD COLUMN "invoiceEmail" varchar(320);
ALTER TABLE "shipments" ADD CONSTRAINT "price_qa_completed_by_fk" FOREIGN KEY ("completedBy") REFERENCES "users" ("id") ON DELETE RESTRICT;

-- Exact synthetic package source table for actual approval writer.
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
	"shelfLocation" varchar(80),
	"claimProof" text,
	"exceptionStatus" varchar(32),
	"exceptionNote" text,
	"billingCategory" varchar(64),
	"claimReviewStatus" varchar(32),
	"claimInfoRevision" integer DEFAULT 0 NOT NULL,
	"claimRequestedAt" timestamp with time zone,
	"claimInfoSubmittedAt" timestamp with time zone,
	"claimInfoReviewedAt" timestamp with time zone,
	"claimReviewedBy" integer,
	"claimPublicRejectReason" text,
	"userId" integer NOT NULL,
	"shipmentId" integer,
	"warehouseId" integer,
	"sourceOrderId" integer,
	"sourceOrderItemId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "packages_trackingNumber_unique" UNIQUE("trackingNumber"),
	CONSTRAINT "v402_packages_claim_revision_check" CHECK ("packages"."claimInfoRevision" >= 0),
	CONSTRAINT "packages_mall_source_check" CHECK ("packages"."sourceOrderItemId" IS NULL OR ("packages"."sourceOrderId" IS NOT NULL AND "packages"."warehouseId" IS NOT NULL))
);

CREATE INDEX "packages_userId_idx" ON "packages" USING btree ("userId");

CREATE INDEX "packages_shipmentId_idx" ON "packages" USING btree ("shipmentId");

CREATE INDEX "packages_status_idx" ON "packages" USING btree ("status","createdAt");

CREATE INDEX "packages_userId_status_idx" ON "packages" USING btree ("userId","status");

CREATE INDEX "packages_warehouseId_status_idx" ON "packages" USING btree ("warehouseId","status");

CREATE UNIQUE INDEX "packages_sourceOrderItemId_unique" ON "packages" USING btree ("sourceOrderItemId");

-- Selected from drizzle/0000_polite_captain_stacy.sql; matches drizzle/schema.ts.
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

-- Selected from drizzle/0000_polite_captain_stacy.sql; matches drizzle/schema.ts.
CREATE TABLE "admin_role_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"roleId" integer NOT NULL,
	"assignedBy" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);

-- Selected from drizzle/0000_polite_captain_stacy.sql; matches drizzle/schema.ts.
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

-- Selected from drizzle/0000_polite_captain_stacy.sql; matches drizzle/schema.ts.
CREATE TABLE "wallets" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"balance" numeric(12, 2) DEFAULT '0' NOT NULL,
	"points" numeric(12, 2) DEFAULT '0' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "wallets_userId_unique" UNIQUE("userId")
);

-- Selected from drizzle/0000_polite_captain_stacy.sql; matches drizzle/schema.ts.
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

-- Selected from drizzle/0022_worried_mathemanic.sql; matches drizzle/schema.ts.
CREATE TABLE "shipment_boxes" (
	"id" serial PRIMARY KEY NOT NULL,
	"shipmentId" integer NOT NULL,
	"packageId" integer NOT NULL,
	"sourceBoxNumber" integer NOT NULL,
	"displaySequence" integer NOT NULL,
	"shipmentBoxNo" varchar(80) NOT NULL,
	"length" real,
	"width" real,
	"height" real,
	"weight" real,
	"cbm" real,
	"type" varchar(32),
	"remark" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);

-- Selected from drizzle/0025_v394_mall_warehouses_manual.sql; matches drizzle/schema.ts.
CREATE TABLE "warehouses" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(128) NOT NULL,
	"recipient" varchar(128) NOT NULL,
	"phone" varchar(32) NOT NULL,
	"postalCode" varchar(16) DEFAULT '' NOT NULL,
	"address" text NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"isDefault" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "warehouses_default_active_check" CHECK (NOT "warehouses"."isDefault" OR "warehouses"."isActive"),
	CONSTRAINT "warehouses_revision_check" CHECK ("warehouses"."revision" > 0),
	CONSTRAINT "warehouses_required_check" CHECK (length(trim("warehouses"."code")) > 0 AND length(trim("warehouses"."name")) > 0 AND length(trim("warehouses"."recipient")) > 0 AND length(trim("warehouses"."phone")) > 0 AND length(trim("warehouses"."address")) > 0)
);

CREATE UNIQUE INDEX dispatch_admin_assignment_unique ON admin_role_assignments("userId","roleId");
CREATE UNIQUE INDEX dispatch_shipbox_sequence_unique ON shipment_boxes("shipmentId","displaySequence");
CREATE UNIQUE INDEX dispatch_shipbox_label_unique ON shipment_boxes("shipmentBoxNo");
CREATE UNIQUE INDEX dispatch_warehouse_code_unique ON warehouses(code);
CREATE UNIQUE INDEX dispatch_warehouse_default_unique ON warehouses("isDefault") WHERE "isDefault"=true;

-- Exact isolated synthetic use of existing picking draft, not a new migration.
CREATE TABLE warehouse_picking_tasks (
 shipment_id integer PRIMARY KEY REFERENCES shipments(id) ON DELETE RESTRICT,
 owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
 parent_revision integer NOT NULL CHECK (parent_revision > 0),
 revision integer NOT NULL CHECK (revision > 0),
 state text NOT NULL CHECK (state IN ('OPEN','COMPLETED')),
 dto jsonb NOT NULL,
 CHECK ((dto->>'shipmentId')::integer=shipment_id AND (dto->>'ownerId')::integer=owner_id AND (dto->>'warehouseId')::integer=warehouse_id AND (dto->>'revision')::integer=revision AND (dto->>'parentRevision')::integer=parent_revision AND dto->>'state'=state AND jsonb_typeof(dto->'boxes')='array')
);
CREATE TABLE warehouse_picking_receipts (
 actor_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
 shipment_id integer NOT NULL REFERENCES shipments(id) ON DELETE RESTRICT,
 operation_key varchar(128) NOT NULL CHECK (operation_key ~ '^[A-Za-z0-9_-]{16,128}$'),
 request_hash char(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
 dto jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (actor_id,warehouse_id,shipment_id,operation_key)
);
CREATE TABLE warehouse_picking_audit (
 id bigserial PRIMARY KEY,
 actor_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 shipment_id integer NOT NULL REFERENCES shipments(id) ON DELETE RESTRICT,
 owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
 operation_key varchar(128) NOT NULL,
 action text NOT NULL CHECK (action IN ('CREATE','SCAN','MANUAL_CONFIRM','MISSING','COMPLETE')),
 revision integer NOT NULL CHECK (revision > 0),
 evidence jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (actor_id,warehouse_id,shipment_id,operation_key),
 UNIQUE (shipment_id,revision)
);
CREATE INDEX warehouse_picking_tasks_scope_idx ON warehouse_picking_tasks(warehouse_id,state,shipment_id);
-- Server service is sole writer. Immutable audit/receipt must never be given client UPDATE/DELETE.
CREATE FUNCTION warehouse_picking_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'warehouse evidence is immutable'; END $$;
CREATE TRIGGER warehouse_picking_receipts_immutable BEFORE UPDATE OR DELETE ON warehouse_picking_receipts FOR EACH ROW EXECUTE FUNCTION warehouse_picking_immutable();
CREATE TRIGGER warehouse_picking_audit_immutable BEFORE UPDATE OR DELETE ON warehouse_picking_audit FOR EACH ROW EXECUTE FUNCTION warehouse_picking_immutable();
