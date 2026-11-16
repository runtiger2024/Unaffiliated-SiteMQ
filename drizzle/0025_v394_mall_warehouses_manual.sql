-- V394 additive migration; NOT auto-registered, NOT applied by generation.
-- Execute only through scripts/apply-v394-migration.mjs after separate authorization.
-- No warehouse_info import, seed data, old-package backfill or old-payment enum change.
-- Runner must BEGIN, set authorization and COMMIT/ROLLBACK on one connection.
DO $$ BEGIN
  IF current_setting('v394.migration_authorized', true) IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'V394 manual authorization is required';
  END IF;
  IF current_setting('v394.migration_target', true) NOT IN ('isolated', 'production') OR current_setting('v394.migration_target', true) IS NULL THEN
    RAISE EXCEPTION 'V394 explicit migration target is required';
  END IF;
  IF current_setting('v394.migration_target', true) = 'production' AND current_setting('v394.production_authorized', true) IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'V394 separate production authorization is required';
  END IF;
END $$;
SELECT pg_advisory_xact_lock(394, 1);
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE "mall_cart_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"productId" integer NOT NULL,
	"skuId" integer NOT NULL,
	"quantity" integer NOT NULL,
	"deliveryMode" varchar(16) NOT NULL,
	"selected" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallCartItems_quantity_check" CHECK ("mall_cart_items"."quantity" BETWEEN 1 AND 10000),
	CONSTRAINT "mallCartItems_deliveryMode_check" CHECK ("mall_cart_items"."deliveryMode" IN ('WAREHOUSE','DIRECT_TW'))
);


CREATE TABLE "mall_extra_charge_quotes" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderId" integer NOT NULL,
	"groupId" integer NOT NULL,
	"revision" integer NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"description" text NOT NULL,
	"status" varchar(16) DEFAULT 'QUOTED' NOT NULL,
	"acceptedAt" timestamp with time zone,
	"acceptedBy" integer,
	"createdBy" integer,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallQuotes_amount_check" CHECK ("mall_extra_charge_quotes"."amount" >= 0 AND "mall_extra_charge_quotes"."amount" <= 999999999999.99),
	CONSTRAINT "mallQuotes_status_check" CHECK ("mall_extra_charge_quotes"."status" IN ('QUOTED','ACCEPTED','SUPERSEDED')),
	CONSTRAINT "mallQuotes_revision_description_check" CHECK ("mall_extra_charge_quotes"."revision" > 0 AND length(trim("mall_extra_charge_quotes"."description")) > 0),
	CONSTRAINT "mallQuotes_acceptance_check" CHECK ("mall_extra_charge_quotes"."status" <> 'ACCEPTED' OR ("mall_extra_charge_quotes"."acceptedAt" IS NOT NULL ))
);


CREATE TABLE "mall_fulfillment_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderId" integer NOT NULL,
	"deliveryMode" varchar(16) NOT NULL,
	"warehouseId" integer NOT NULL,
	"saleMode" varchar(16) NOT NULL,
	"batchKey" varchar(64) DEFAULT '' NOT NULL,
	"leadTimeDays" integer,
	"warehouseSnapshot" json NOT NULL,
	"recipientSnapshot" json NOT NULL,
	"status" varchar(32) DEFAULT 'PENDING' NOT NULL,
	"extraChargeStatus" varchar(16) NOT NULL,
	"quoteRevision" integer DEFAULT 0 NOT NULL,
	"trackingNumber" varchar(128),
	"carrier" varchar(128),
	"fulfilledAt" timestamp with time zone,
	"completedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallGroups_delivery_check" CHECK ("mall_fulfillment_groups"."deliveryMode" IN ('WAREHOUSE','DIRECT_TW')),
	CONSTRAINT "mallGroups_sale_check" CHECK ("mall_fulfillment_groups"."saleMode" IN ('IN_STOCK','PREORDER')),
	CONSTRAINT "mallGroups_status_check" CHECK ("mall_fulfillment_groups"."status" IN ('PENDING','READY','PARTIALLY_FULFILLED','FULFILLED','COMPLETED','CANCELLED')),
	CONSTRAINT "mallGroups_extra_check" CHECK ("mall_fulfillment_groups"."extraChargeStatus" IN ('UNCONFIRMED','QUOTED','ACCEPTED','PAID','NOT_REQUIRED')),
	CONSTRAINT "mallGroups_quoteRevision_check" CHECK ("mall_fulfillment_groups"."quoteRevision" >= 0 AND ("mall_fulfillment_groups"."deliveryMode" <> 'WAREHOUSE' OR "mall_fulfillment_groups"."extraChargeStatus" = 'NOT_REQUIRED') AND ("mall_fulfillment_groups"."deliveryMode" <> 'DIRECT_TW' OR "mall_fulfillment_groups"."quoteRevision" > 0 OR "mall_fulfillment_groups"."extraChargeStatus" = 'UNCONFIRMED')),
	CONSTRAINT "mallGroups_leadTime_check" CHECK (("mall_fulfillment_groups"."leadTimeDays" IS NULL OR "mall_fulfillment_groups"."leadTimeDays" BETWEEN 1 AND 3650) AND ("mall_fulfillment_groups"."saleMode" <> 'PREORDER' OR "mall_fulfillment_groups"."leadTimeDays" IS NOT NULL))
);


CREATE TABLE "mall_order_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderId" integer NOT NULL,
	"userId" integer,
	"groupId" integer,
	"type" varchar(64) NOT NULL,
	"message" text NOT NULL,
	"actorUserId" integer,
	"metadata" json,
	"dedupeKey" varchar(128),
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallEvents_type_message_check" CHECK (length(trim("mall_order_events"."type")) > 0 AND length(trim("mall_order_events"."message")) > 0)
);


CREATE TABLE "mall_order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderId" integer NOT NULL,
	"groupId" integer NOT NULL,
	"productId" integer NOT NULL,
	"skuId" integer NOT NULL,
	"quantity" integer NOT NULL,
	"deliveryMode" varchar(16) NOT NULL,
	"saleMode" varchar(16) NOT NULL,
	"warehouseId" integer NOT NULL,
	"leadTimeDays" integer,
	"batchKey" varchar(64) DEFAULT '' NOT NULL,
	"unitPrice" numeric(14, 2) NOT NULL,
	"lineTotal" numeric(14, 2) NOT NULL,
	"snapshot" json NOT NULL,
	"reservationReleasedAt" timestamp with time zone,
	"fulfilledAt" timestamp with time zone,
	"receivedBackAt" timestamp with time zone,
	"restockedAt" timestamp with time zone,
	"packageId" integer,
	"trackingNumber" varchar(128),
	"carrier" varchar(128),
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallItems_quantity_check" CHECK ("mall_order_items"."quantity" BETWEEN 1 AND 10000),
	CONSTRAINT "mallItems_unitPrice_check" CHECK ("mall_order_items"."unitPrice" > 0 AND "mall_order_items"."unitPrice" <= 999999999999.99),
	CONSTRAINT "mallItems_lineTotal_check" CHECK ("mall_order_items"."lineTotal" > 0 AND "mall_order_items"."lineTotal" <= 999999999999.99),
	CONSTRAINT "mallItems_lineTotal_check_exact" CHECK ("mall_order_items"."lineTotal" = "mall_order_items"."unitPrice" * "mall_order_items"."quantity"),
	CONSTRAINT "mallItems_delivery_check" CHECK ("mall_order_items"."deliveryMode" IN ('WAREHOUSE','DIRECT_TW')),
	CONSTRAINT "mallItems_sale_check" CHECK ("mall_order_items"."saleMode" IN ('IN_STOCK','PREORDER')),
	CONSTRAINT "mallItems_restock_check" CHECK (("mall_order_items"."restockedAt" IS NULL OR "mall_order_items"."fulfilledAt" IS NULL OR "mall_order_items"."receivedBackAt" IS NOT NULL) AND NOT ("mall_order_items"."restockedAt" IS NOT NULL AND "mall_order_items"."reservationReleasedAt" IS NOT NULL)),
	CONSTRAINT "mallItems_leadTime_check" CHECK (("mall_order_items"."leadTimeDays" IS NULL OR "mall_order_items"."leadTimeDays" BETWEEN 1 AND 3650) AND ("mall_order_items"."saleMode" <> 'PREORDER' OR "mall_order_items"."leadTimeDays" IS NOT NULL))
);


CREATE TABLE "mall_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderNo" varchar(64) NOT NULL,
	"userId" integer,
	"idempotencyKey" varchar(128) NOT NULL,
	"requestHash" varchar(64) NOT NULL,
	"status" varchar(32) DEFAULT 'OPEN' NOT NULL,
	"paymentStatus" varchar(16) DEFAULT 'PENDING' NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" varchar(3) DEFAULT 'TWD' NOT NULL,
	"recipientSnapshot" json NOT NULL,
	"invoiceSnapshot" json NOT NULL,
	"customerNote" text,
	"paymentWindowHours" integer,
	"expiresAt" timestamp with time zone,
	"invoiceStatus" varchar(16) DEFAULT 'NONE' NOT NULL,
	"invoiceId" integer,
	"invoiceNumber" varchar(64),
	"invoiceRequestKey" varchar(128),
	"revision" integer DEFAULT 1 NOT NULL,
	"cancelledAt" timestamp with time zone,
	"completedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallOrders_status_check" CHECK ("mall_orders"."status" IN ('OPEN','CANCELLED','EXPIRED','COMPLETED','RETURN_REQUESTED','RETURNED')),
	CONSTRAINT "mallOrders_paymentStatus_check" CHECK ("mall_orders"."paymentStatus" IN ('PENDING','REVIEWING','APPROVED','REJECTED','REFUNDED')),
	CONSTRAINT "mallOrders_invoiceStatus_check" CHECK ("mall_orders"."invoiceStatus" IN ('NONE','ISSUING','ISSUED','ERROR','VOIDED')),
	CONSTRAINT "mallOrders_amount_check" CHECK ("mall_orders"."amount" > 0 AND "mall_orders"."amount" <= 999999999999.99),
	CONSTRAINT "mallOrders_currency_revision_check" CHECK ("mall_orders"."currency" = 'TWD' AND "mall_orders"."revision" > 0),
	CONSTRAINT "mallOrders_paymentWindow_check" CHECK (("mall_orders"."paymentWindowHours" IS NULL AND "mall_orders"."expiresAt" IS NULL) OR ("mall_orders"."paymentWindowHours" BETWEEN 1 AND 8760 AND "mall_orders"."expiresAt" IS NOT NULL AND "mall_orders"."expiresAt" > "mall_orders"."createdAt"))
);


CREATE TABLE "mall_payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderId" integer NOT NULL,
	"userId" integer,
	"groupId" integer,
	"quoteId" integer,
	"purpose" varchar(8) NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" varchar(3) DEFAULT 'TWD' NOT NULL,
	"status" varchar(16) DEFAULT 'PENDING' NOT NULL,
	"proofUrl" text,
	"bankLastFive" varchar(5),
	"note" text,
	"submittedAt" timestamp with time zone,
	"reviewedBy" integer,
	"reviewedAt" timestamp with time zone,
	"reviewReason" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallPayments_purpose_check" CHECK (("mall_payments"."purpose" = 'BASE' AND "mall_payments"."groupId" IS NULL AND "mall_payments"."quoteId" IS NULL) OR ("mall_payments"."purpose" = 'EXTRA' AND "mall_payments"."groupId" IS NOT NULL AND "mall_payments"."quoteId" IS NOT NULL)),
	CONSTRAINT "mallPayments_amount_check" CHECK ("mall_payments"."amount" > 0 AND "mall_payments"."amount" <= 999999999999.99),
	CONSTRAINT "mallPayments_status_check" CHECK ("mall_payments"."status" IN ('PENDING','REVIEWING','APPROVED','REJECTED','REFUNDED')),
	CONSTRAINT "mallPayments_currency_check" CHECK ("mall_payments"."currency" = 'TWD'),
	CONSTRAINT "mallPayments_bankLastFive_check" CHECK ("mall_payments"."bankLastFive" IS NULL OR "mall_payments"."bankLastFive" ~ '^[0-9]{5}$'),
	CONSTRAINT "mallPayments_proof_check" CHECK ("mall_payments"."status" <> 'REVIEWING' OR ("mall_payments"."proofUrl" IS NOT NULL AND "mall_payments"."submittedAt" IS NOT NULL)),
	CONSTRAINT "mallPayments_review_check" CHECK ("mall_payments"."status" NOT IN ('APPROVED','REJECTED','REFUNDED') OR ("mall_payments"."reviewedAt" IS NOT NULL))
);


CREATE TABLE "mall_products" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(256) NOT NULL,
	"description" text NOT NULL,
	"imageUrls" json DEFAULT '[]'::json NOT NULL,
	"warehouseId" integer NOT NULL,
	"isActive" boolean DEFAULT false NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallProducts_name_revision_check" CHECK (length(trim("mall_products"."name")) > 0 AND "mall_products"."revision" > 0)
);


CREATE TABLE "mall_returns" (
	"id" serial PRIMARY KEY NOT NULL,
	"orderId" integer NOT NULL,
	"userId" integer,
	"status" varchar(16) DEFAULT 'REQUESTED' NOT NULL,
	"reason" text NOT NULL,
	"reviewReason" text,
	"reviewedBy" integer,
	"refundedAmount" numeric(14, 2),
	"bankReference" varchar(128),
	"refundedAt" timestamp with time zone,
	"refundRecordedBy" integer,
	"requestedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewedAt" timestamp with time zone,
	"receivedAt" timestamp with time zone,
	"receivedItemIds" json DEFAULT '[]'::json NOT NULL,
	"restockedItemIds" json DEFAULT '[]'::json NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallReturns_status_check" CHECK ("mall_returns"."status" IN ('REQUESTED','APPROVED','REJECTED','RECEIVED','REFUNDED')),
	CONSTRAINT "mallReturns_reason_check" CHECK (length(trim("mall_returns"."reason")) > 0),
	CONSTRAINT "mallReturns_refund_amount_check" CHECK ("mall_returns"."refundedAmount" IS NULL OR ("mall_returns"."refundedAmount" > 0 AND "mall_returns"."refundedAmount" <= 999999999999.99)),
	CONSTRAINT "mallReturns_review_check" CHECK ("mall_returns"."status" = 'REQUESTED' OR ("mall_returns"."reviewedAt" IS NOT NULL)),
	CONSTRAINT "mallReturns_refund_check" CHECK ("mall_returns"."status" <> 'REFUNDED' OR ("mall_returns"."refundedAmount" IS NOT NULL AND "mall_returns"."bankReference" IS NOT NULL AND length(trim("mall_returns"."bankReference")) > 0 AND "mall_returns"."refundedAt" IS NOT NULL ))
);


CREATE TABLE "mall_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"paymentWindowHours" integer,
	"notices" json DEFAULT '[]'::json NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallSettings_singleton_check" CHECK ("mall_settings"."id" = 1 AND "mall_settings"."revision" > 0),
	CONSTRAINT "mallSettings_paymentWindow_check" CHECK ("mall_settings"."paymentWindowHours" IS NULL OR "mall_settings"."paymentWindowHours" BETWEEN 1 AND 8760)
);


CREATE TABLE "mall_skus" (
	"id" serial PRIMARY KEY NOT NULL,
	"productId" integer NOT NULL,
	"skuCode" varchar(64) NOT NULL,
	"combinationKey" text NOT NULL,
	"color" varchar(64) DEFAULT '' NOT NULL,
	"size" varchar(64) DEFAULT '' NOT NULL,
	"style" varchar(64) DEFAULT '' NOT NULL,
	"imageUrl" text,
	"warehousePrice" numeric(14, 2) NOT NULL,
	"directPrice" numeric(14, 2) NOT NULL,
	"saleMode" varchar(16) NOT NULL,
	"stockOnHand" integer DEFAULT 0 NOT NULL,
	"stockReserved" integer DEFAULT 0 NOT NULL,
	"preorderLimit" integer,
	"preorderReserved" integer DEFAULT 0 NOT NULL,
	"leadTimeDays" integer,
	"batchKey" varchar(64) DEFAULT '' NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mallSkus_saleMode_check" CHECK ("mall_skus"."saleMode" IN ('IN_STOCK','PREORDER')),
	CONSTRAINT "mallSkus_warehousePrice_check" CHECK ("mall_skus"."warehousePrice" > 0 AND "mall_skus"."warehousePrice" <= 999999999999.99),
	CONSTRAINT "mallSkus_directPrice_check" CHECK ("mall_skus"."directPrice" > 0 AND "mall_skus"."directPrice" <= 999999999999.99),
	CONSTRAINT "mallSkus_stock_check" CHECK ("mall_skus"."stockOnHand" >= 0 AND "mall_skus"."stockReserved" >= 0 AND "mall_skus"."stockReserved" <= "mall_skus"."stockOnHand" AND "mall_skus"."preorderReserved" >= 0 AND ("mall_skus"."preorderLimit" IS NULL OR ("mall_skus"."preorderLimit" >= "mall_skus"."preorderReserved")) AND ("mall_skus"."preorderLimit" IS NOT NULL OR "mall_skus"."preorderReserved" = 0)),
	CONSTRAINT "mallSkus_preorder_check" CHECK (("mall_skus"."saleMode" <> 'PREORDER' OR ("mall_skus"."preorderLimit" IS NOT NULL AND "mall_skus"."leadTimeDays" IS NOT NULL)) AND ("mall_skus"."leadTimeDays" IS NULL OR "mall_skus"."leadTimeDays" BETWEEN 1 AND 3650)),
	CONSTRAINT "mallSkus_revision_code_check" CHECK ("mall_skus"."revision" > 0 AND length(trim("mall_skus"."skuCode")) > 0)
);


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


ALTER TABLE "packages" ADD COLUMN "warehouseId" integer;

ALTER TABLE "packages" ADD COLUMN "sourceOrderId" integer;

ALTER TABLE "packages" ADD COLUMN "sourceOrderItemId" integer;

ALTER TABLE "shipments" ADD COLUMN "warehouseId" integer;

ALTER TABLE "shipments" ADD COLUMN "sourceOrderId" integer;

ALTER TABLE "shipments" ADD COLUMN "sourceOrderItemId" integer;

CREATE UNIQUE INDEX "mallCartItems_user_sku_delivery_unique" ON "mall_cart_items" USING btree ("userId","skuId","deliveryMode");

CREATE INDEX "mallCartItems_user_selected_idx" ON "mall_cart_items" USING btree ("userId","selected");

CREATE UNIQUE INDEX "mallQuotes_group_revision_unique" ON "mall_extra_charge_quotes" USING btree ("groupId","revision");

CREATE UNIQUE INDEX "mallQuotes_id_order_group_unique" ON "mall_extra_charge_quotes" USING btree ("id","orderId","groupId");

CREATE UNIQUE INDEX "mallQuotes_single_current_unique" ON "mall_extra_charge_quotes" USING btree ("groupId") WHERE "mall_extra_charge_quotes"."status" <> 'SUPERSEDED';

CREATE UNIQUE INDEX "mallGroups_id_order_unique" ON "mall_fulfillment_groups" USING btree ("id","orderId");

CREATE UNIQUE INDEX "mallGroups_batch_unique" ON "mall_fulfillment_groups" USING btree ("orderId","deliveryMode","warehouseId","saleMode","batchKey",coalesce("leadTimeDays", 0));

CREATE INDEX "mallGroups_warehouse_status_idx" ON "mall_fulfillment_groups" USING btree ("warehouseId","status");

CREATE INDEX "mallGroups_orderId_idx" ON "mall_fulfillment_groups" USING btree ("orderId");

CREATE UNIQUE INDEX "mallEvents_order_dedupe_unique" ON "mall_order_events" USING btree ("orderId","dedupeKey");

CREATE INDEX "mallEvents_order_created_idx" ON "mall_order_events" USING btree ("orderId","createdAt");

CREATE INDEX "mallEvents_user_created_idx" ON "mall_order_events" USING btree ("userId","createdAt");

CREATE UNIQUE INDEX "mallItems_id_order_unique" ON "mall_order_items" USING btree ("id","orderId");

CREATE UNIQUE INDEX "mallItems_packageId_unique" ON "mall_order_items" USING btree ("packageId");

CREATE UNIQUE INDEX "mallItems_id_warehouse_unique" ON "mall_order_items" USING btree ("id","warehouseId");

CREATE INDEX "mallItems_orderId_idx" ON "mall_order_items" USING btree ("orderId");

CREATE INDEX "mallItems_groupId_idx" ON "mall_order_items" USING btree ("groupId");

CREATE INDEX "mallItems_skuId_idx" ON "mall_order_items" USING btree ("skuId");

CREATE INDEX "mallItems_warehouse_idx" ON "mall_order_items" USING btree ("warehouseId");

CREATE UNIQUE INDEX "mallOrders_orderNo_unique" ON "mall_orders" USING btree ("orderNo");

CREATE UNIQUE INDEX "mallOrders_user_idempotency_unique" ON "mall_orders" USING btree ("userId","idempotencyKey");

CREATE UNIQUE INDEX "mallOrders_id_user_unique" ON "mall_orders" USING btree ("id","userId");

CREATE UNIQUE INDEX "mallOrders_invoiceId_unique" ON "mall_orders" USING btree ("invoiceId");

CREATE UNIQUE INDEX "mallOrders_invoiceRequestKey_unique" ON "mall_orders" USING btree ("invoiceRequestKey");

CREATE INDEX "mallOrders_user_created_idx" ON "mall_orders" USING btree ("userId","createdAt");

CREATE INDEX "mallOrders_status_expiry_idx" ON "mall_orders" USING btree ("status","expiresAt");

CREATE INDEX "mallOrders_payment_status_idx" ON "mall_orders" USING btree ("paymentStatus");

CREATE UNIQUE INDEX "mallPayments_base_order_unique" ON "mall_payments" USING btree ("orderId") WHERE "mall_payments"."purpose" = 'BASE';

CREATE UNIQUE INDEX "mallPayments_quote_unique" ON "mall_payments" USING btree ("quoteId");

CREATE INDEX "mallPayments_status_created_idx" ON "mall_payments" USING btree ("status","createdAt");

CREATE INDEX "mallPayments_orderId_idx" ON "mall_payments" USING btree ("orderId");

CREATE INDEX "mallPayments_userId_idx" ON "mall_payments" USING btree ("userId");

CREATE INDEX "mallProducts_active_sort_idx" ON "mall_products" USING btree ("isActive","sortOrder","id");

CREATE INDEX "mallProducts_warehouseId_idx" ON "mall_products" USING btree ("warehouseId");

CREATE UNIQUE INDEX "mallReturns_active_order_unique" ON "mall_returns" USING btree ("orderId") WHERE "mall_returns"."status" <> 'REJECTED';

CREATE UNIQUE INDEX "mallReturns_bankReference_unique" ON "mall_returns" USING btree ("bankReference");

CREATE INDEX "mallReturns_orderId_idx" ON "mall_returns" USING btree ("orderId");

CREATE INDEX "mallReturns_status_requested_idx" ON "mall_returns" USING btree ("status","requestedAt");

CREATE UNIQUE INDEX "mallSkus_skuCode_unique" ON "mall_skus" USING btree ("skuCode");

CREATE UNIQUE INDEX "mallSkus_combination_unique" ON "mall_skus" USING btree ("productId","combinationKey");

CREATE UNIQUE INDEX "mallSkus_id_product_unique" ON "mall_skus" USING btree ("id","productId");

CREATE INDEX "mallSkus_product_active_idx" ON "mall_skus" USING btree ("productId","isActive");

CREATE UNIQUE INDEX "warehouses_code_unique" ON "warehouses" USING btree ("code");

CREATE UNIQUE INDEX "warehouses_single_default_unique" ON "warehouses" USING btree ("isDefault") WHERE "warehouses"."isDefault" = true;

CREATE INDEX "warehouses_active_idx" ON "warehouses" USING btree ("isActive");

CREATE INDEX "packages_warehouseId_status_idx" ON "packages" USING btree ("warehouseId","status");

CREATE UNIQUE INDEX "packages_sourceOrderItemId_unique" ON "packages" USING btree ("sourceOrderItemId");

CREATE INDEX "shipments_warehouseId_status_idx" ON "shipments" USING btree ("warehouseId","status");

CREATE INDEX "shipments_sourceOrderId_idx" ON "shipments" USING btree ("sourceOrderId");

ALTER TABLE "mall_cart_items" ADD CONSTRAINT "mall_cart_items_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "mall_cart_items" ADD CONSTRAINT "mall_cart_items_productId_mall_products_id_fk" FOREIGN KEY ("productId") REFERENCES "public"."mall_products"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_cart_items" ADD CONSTRAINT "mallCartItems_sku_product_fk" FOREIGN KEY ("skuId","productId") REFERENCES "public"."mall_skus"("id","productId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_extra_charge_quotes" ADD CONSTRAINT "mall_extra_charge_quotes_orderId_mall_orders_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."mall_orders"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_extra_charge_quotes" ADD CONSTRAINT "mall_extra_charge_quotes_acceptedBy_users_id_fk" FOREIGN KEY ("acceptedBy") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_extra_charge_quotes" ADD CONSTRAINT "mall_extra_charge_quotes_createdBy_users_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_extra_charge_quotes" ADD CONSTRAINT "mallQuotes_group_order_fk" FOREIGN KEY ("groupId","orderId") REFERENCES "public"."mall_fulfillment_groups"("id","orderId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_fulfillment_groups" ADD CONSTRAINT "mall_fulfillment_groups_orderId_mall_orders_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."mall_orders"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_fulfillment_groups" ADD CONSTRAINT "mall_fulfillment_groups_warehouseId_warehouses_id_fk" FOREIGN KEY ("warehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_order_events" ADD CONSTRAINT "mall_order_events_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_order_events" ADD CONSTRAINT "mall_order_events_actorUserId_users_id_fk" FOREIGN KEY ("actorUserId") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_order_events" ADD CONSTRAINT "mallEvents_order_user_fk" FOREIGN KEY ("orderId","userId") REFERENCES "public"."mall_orders"("id","userId") ON DELETE restrict ON UPDATE cascade;

ALTER TABLE "mall_order_events" ADD CONSTRAINT "mallEvents_group_order_fk" FOREIGN KEY ("groupId","orderId") REFERENCES "public"."mall_fulfillment_groups"("id","orderId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_order_items" ADD CONSTRAINT "mall_order_items_orderId_mall_orders_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."mall_orders"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_order_items" ADD CONSTRAINT "mall_order_items_productId_mall_products_id_fk" FOREIGN KEY ("productId") REFERENCES "public"."mall_products"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_order_items" ADD CONSTRAINT "mall_order_items_warehouseId_warehouses_id_fk" FOREIGN KEY ("warehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_order_items" ADD CONSTRAINT "mall_order_items_packageId_packages_id_fk" FOREIGN KEY ("packageId") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_order_items" ADD CONSTRAINT "mallItems_group_order_fk" FOREIGN KEY ("groupId","orderId") REFERENCES "public"."mall_fulfillment_groups"("id","orderId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_order_items" ADD CONSTRAINT "mallItems_sku_product_fk" FOREIGN KEY ("skuId","productId") REFERENCES "public"."mall_skus"("id","productId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_orders" ADD CONSTRAINT "mall_orders_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_orders" ADD CONSTRAINT "mall_orders_invoiceId_invoices_id_fk" FOREIGN KEY ("invoiceId") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_payments" ADD CONSTRAINT "mall_payments_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_payments" ADD CONSTRAINT "mall_payments_reviewedBy_users_id_fk" FOREIGN KEY ("reviewedBy") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_payments" ADD CONSTRAINT "mallPayments_order_user_fk" FOREIGN KEY ("orderId","userId") REFERENCES "public"."mall_orders"("id","userId") ON DELETE restrict ON UPDATE cascade;

ALTER TABLE "mall_payments" ADD CONSTRAINT "mallPayments_group_order_fk" FOREIGN KEY ("groupId","orderId") REFERENCES "public"."mall_fulfillment_groups"("id","orderId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_payments" ADD CONSTRAINT "mallPayments_quote_order_group_fk" FOREIGN KEY ("quoteId","orderId","groupId") REFERENCES "public"."mall_extra_charge_quotes"("id","orderId","groupId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_products" ADD CONSTRAINT "mall_products_warehouseId_warehouses_id_fk" FOREIGN KEY ("warehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "mall_returns" ADD CONSTRAINT "mall_returns_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_returns" ADD CONSTRAINT "mall_returns_reviewedBy_users_id_fk" FOREIGN KEY ("reviewedBy") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_returns" ADD CONSTRAINT "mall_returns_refundRecordedBy_users_id_fk" FOREIGN KEY ("refundRecordedBy") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;

ALTER TABLE "mall_returns" ADD CONSTRAINT "mallReturns_order_user_fk" FOREIGN KEY ("orderId","userId") REFERENCES "public"."mall_orders"("id","userId") ON DELETE restrict ON UPDATE cascade;

ALTER TABLE "mall_skus" ADD CONSTRAINT "mall_skus_productId_mall_products_id_fk" FOREIGN KEY ("productId") REFERENCES "public"."mall_products"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "packages" ADD CONSTRAINT "packages_warehouseId_warehouses_id_fk" FOREIGN KEY ("warehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "packages" ADD CONSTRAINT "packages_sourceOrderId_mall_orders_id_fk" FOREIGN KEY ("sourceOrderId") REFERENCES "public"."mall_orders"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "packages" ADD CONSTRAINT "packages_sourceOrderItemId_mall_order_items_id_fk" FOREIGN KEY ("sourceOrderItemId") REFERENCES "public"."mall_order_items"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "packages" ADD CONSTRAINT "packages_mall_item_order_fk" FOREIGN KEY ("sourceOrderItemId","sourceOrderId") REFERENCES "public"."mall_order_items"("id","orderId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "packages" ADD CONSTRAINT "packages_mall_item_warehouse_fk" FOREIGN KEY ("sourceOrderItemId","warehouseId") REFERENCES "public"."mall_order_items"("id","warehouseId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_warehouseId_warehouses_id_fk" FOREIGN KEY ("warehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_sourceOrderId_mall_orders_id_fk" FOREIGN KEY ("sourceOrderId") REFERENCES "public"."mall_orders"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_sourceOrderItemId_mall_order_items_id_fk" FOREIGN KEY ("sourceOrderItemId") REFERENCES "public"."mall_order_items"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_mall_item_order_fk" FOREIGN KEY ("sourceOrderItemId","sourceOrderId") REFERENCES "public"."mall_order_items"("id","orderId") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "packages" ADD CONSTRAINT "packages_mall_source_check" CHECK ("packages"."sourceOrderItemId" IS NULL OR ("packages"."sourceOrderId" IS NOT NULL AND "packages"."warehouseId" IS NOT NULL));

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_mall_source_check" CHECK ("shipments"."sourceOrderItemId" IS NULL OR ("shipments"."sourceOrderId" IS NOT NULL AND "shipments"."warehouseId" IS NOT NULL));
