CREATE TABLE "mall_wishlist_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"productId" integer NOT NULL,
	"preferredSkuId" integer,
	"preferredDeliveryMode" varchar(16),
	"savedProductName" varchar(256) NOT NULL,
	"savedSkuLabel" varchar(256),
	"savedSkuCode" varchar(64),
	"savedWarehousePrice" numeric(14, 2),
	"savedDirectPrice" numeric(14, 2),
	"savedPriceAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "v402_wishlist_identity_check" CHECK ("mall_wishlist_items"."userId" > 0 AND "mall_wishlist_items"."productId" > 0 AND length(trim("mall_wishlist_items"."savedProductName")) > 0 AND ("mall_wishlist_items"."preferredSkuId" IS NULL OR "mall_wishlist_items"."preferredSkuId" > 0) AND ("mall_wishlist_items"."preferredDeliveryMode" IS NULL OR "mall_wishlist_items"."preferredDeliveryMode" IN ('WAREHOUSE','DIRECT_TW'))),
	CONSTRAINT "v402_wishlist_price_check" CHECK (("mall_wishlist_items"."savedWarehousePrice" IS NULL OR "mall_wishlist_items"."savedWarehousePrice" BETWEEN 0 AND 999999999999.99) AND ("mall_wishlist_items"."savedDirectPrice" IS NULL OR "mall_wishlist_items"."savedDirectPrice" BETWEEN 0 AND 999999999999.99) AND (("mall_wishlist_items"."savedWarehousePrice" IS NULL AND "mall_wishlist_items"."savedDirectPrice" IS NULL AND "mall_wishlist_items"."savedPriceAt" IS NULL) OR ("mall_wishlist_items"."savedPriceAt" IS NOT NULL AND "mall_wishlist_items"."savedSkuCode" IS NOT NULL AND "mall_wishlist_items"."savedSkuLabel" IS NOT NULL)))
);

--> statement-breakpoint
CREATE TABLE "member_onboarding_progress" (
	"userId" integer PRIMARY KEY NOT NULL,
	"tutorialRevision" varchar(32) DEFAULT 'v402-1' NOT NULL,
	"status" varchar(16) DEFAULT 'not_started' NOT NULL,
	"doneMask" integer DEFAULT 0 NOT NULL,
	"deferredMask" integer DEFAULT 0 NOT NULL,
	"firstPrealertRecordedAt" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "v402_onboarding_check" CHECK ("member_onboarding_progress"."revision" > 0 AND "member_onboarding_progress"."status" IN ('not_started','in_progress','paused','skipped','completed') AND "member_onboarding_progress"."doneMask" BETWEEN 0 AND 15 AND "member_onboarding_progress"."deferredMask" IN (0,4) AND ("member_onboarding_progress"."doneMask" & "member_onboarding_progress"."deferredMask") = 0 AND ("member_onboarding_progress"."status" <> 'completed' OR ("member_onboarding_progress"."doneMask" | "member_onboarding_progress"."deferredMask") = 15) AND (("member_onboarding_progress"."doneMask" & 4) = 0 OR "member_onboarding_progress"."firstPrealertRecordedAt" IS NOT NULL))
);

--> statement-breakpoint
CREATE TABLE "operation_receipts" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor_id" integer NOT NULL,
	"operation_kind" varchar(40) NOT NULL,
	"operation_key" varchar(128) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"resource_ids" jsonb NOT NULL,
	"committed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "v402_operation_receipt_check" CHECK ("operation_receipts"."actor_id" > 0 AND "operation_receipts"."operation_kind" IN ('package_create','package_batch_create','package_update') AND "operation_receipts"."operation_key" ~ '^[A-Za-z0-9_-]{8,128}$' AND "operation_receipts"."request_hash" ~ '^[a-f0-9]{64}$' AND jsonb_typeof("operation_receipts"."resource_ids") = 'array' AND jsonb_array_length("operation_receipts"."resource_ids") > 0 AND NOT jsonb_path_exists("operation_receipts"."resource_ids", '$[*] ? (@.type() != "number" || @ <= 0 || @ > 2147483647 || @.floor() != @)'))
);

--> statement-breakpoint
CREATE TABLE "package_claim_submission_receipts" (
	"packageId" integer NOT NULL,
	"userId" integer NOT NULL,
	"requestId" varchar(64) NOT NULL,
	"payloadHash" varchar(64) NOT NULL,
	"resultRevision" integer NOT NULL,
	"submittedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "package_claim_submission_receipts_packageId_userId_requestId_pk" PRIMARY KEY("packageId","userId","requestId"),
	CONSTRAINT "v402_claim_receipt_check" CHECK ("package_claim_submission_receipts"."resultRevision" >= 0 AND "package_claim_submission_receipts"."payloadHash" ~ '^[a-f0-9]{64}$' AND "package_claim_submission_receipts"."requestId" ~ '^[A-Za-z0-9_-]{8,64}$')
);

--> statement-breakpoint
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

--> statement-breakpoint
CREATE TABLE "warehouse_exception_cases" (
	"id" serial PRIMARY KEY NOT NULL,
	"packageId" integer,
	"trackingNumber" varchar(128),
	"normalizedTracking" varchar(128) NOT NULL,
	"originalWarehouseId" integer,
	"observedWarehouseId" integer,
	"responsibleWarehouseId" integer,
	"openedBy" integer NOT NULL,
	"assigneeId" integer,
	"category" varchar(32) NOT NULL,
	"reason" text NOT NULL,
	"status" varchar(16) DEFAULT 'OPEN' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"conclusion" text,
	"resolvedAt" timestamp with time zone,
	"clientRequestId" varchar(128) NOT NULL,
	"requestHash" varchar(64) NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "v402_exception_case_check" CHECK (("warehouse_exception_cases"."packageId" IS NOT NULL OR ("warehouse_exception_cases"."trackingNumber" IS NOT NULL AND length(trim("warehouse_exception_cases"."trackingNumber")) > 0)) AND length("warehouse_exception_cases"."normalizedTracking") > 0 AND "warehouse_exception_cases"."revision" >= 0 AND "warehouse_exception_cases"."category" IN ('WRONG_WAREHOUSE','LABEL_MISMATCH','DAMAGED','MISSING','OTHER') AND length(trim("warehouse_exception_cases"."reason")) > 0 AND "warehouse_exception_cases"."status" IN ('OPEN','IN_PROGRESS','RESOLVED') AND (("warehouse_exception_cases"."status" = 'RESOLVED' AND "warehouse_exception_cases"."resolvedAt" IS NOT NULL AND "warehouse_exception_cases"."conclusion" IS NOT NULL AND length(trim("warehouse_exception_cases"."conclusion")) > 0) OR ("warehouse_exception_cases"."status" <> 'RESOLVED' AND "warehouse_exception_cases"."resolvedAt" IS NULL AND "warehouse_exception_cases"."conclusion" IS NULL)) AND "warehouse_exception_cases"."requestHash" ~ '^[a-f0-9]{64}$')
);

--> statement-breakpoint
CREATE TABLE "warehouse_exception_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"caseId" integer NOT NULL,
	"actorUserId" integer NOT NULL,
	"eventType" varchar(32) NOT NULL,
	"caseRevision" integer NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"clientRequestId" varchar(128) NOT NULL,
	"requestHash" varchar(64) NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "v402_exception_event_check" CHECK ("warehouse_exception_events"."caseRevision" >= 0 AND "warehouse_exception_events"."eventType" IN ('OPENED','COMMENT','EVIDENCE','HANDOFF','ACCEPT','RESOLVE') AND length(trim("warehouse_exception_events"."reason")) > 0 AND jsonb_typeof("warehouse_exception_events"."attachments") = 'array' AND jsonb_array_length("warehouse_exception_events"."attachments") <= 5 AND "warehouse_exception_events"."requestHash" ~ '^[a-f0-9]{64}$')
);

--> statement-breakpoint
ALTER TABLE "line_push_logs" ADD COLUMN "packageId" integer;
--> statement-breakpoint
ALTER TABLE "line_push_logs" ADD COLUMN "claimActivityId" integer;
--> statement-breakpoint
ALTER TABLE "mall_skus" ADD COLUMN "swatchHex" varchar(7);
--> statement-breakpoint
ALTER TABLE "mall_skus" ADD COLUMN "appearanceSummary" varchar(500);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "memberHiddenAt" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "memberHideOperationId" uuid;
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "memberUndoUntil" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "memberVisibilityRevision" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "claimInfoRevision" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "claimRequestedAt" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "claimInfoSubmittedAt" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "claimInfoReviewedAt" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "claimReviewedBy" integer;
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "claimPublicRejectReason" text;
--> statement-breakpoint
ALTER TABLE "mall_wishlist_items" ADD CONSTRAINT "mall_wishlist_items_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mall_wishlist_items" ADD CONSTRAINT "mall_wishlist_items_productId_mall_products_id_fk" FOREIGN KEY ("productId") REFERENCES "public"."mall_products"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mall_wishlist_items" ADD CONSTRAINT "mall_wishlist_items_preferredSkuId_mall_skus_id_fk" FOREIGN KEY ("preferredSkuId") REFERENCES "public"."mall_skus"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "member_onboarding_progress" ADD CONSTRAINT "member_onboarding_progress_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "operation_receipts" ADD CONSTRAINT "operation_receipts_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "package_claim_submission_receipts" ADD CONSTRAINT "package_claim_submission_receipts_packageId_packages_id_fk" FOREIGN KEY ("packageId") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "package_claim_submission_receipts" ADD CONSTRAINT "package_claim_submission_receipts_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_proof_events" ADD CONSTRAINT "payment_proof_events_shipmentId_shipments_id_fk" FOREIGN KEY ("shipmentId") REFERENCES "public"."shipments"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_proof_events" ADD CONSTRAINT "payment_proof_events_mallPaymentId_mall_payments_id_fk" FOREIGN KEY ("mallPaymentId") REFERENCES "public"."mall_payments"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_proof_events" ADD CONSTRAINT "payment_proof_events_bankTransferId_bank_transfers_id_fk" FOREIGN KEY ("bankTransferId") REFERENCES "public"."bank_transfers"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_proof_events" ADD CONSTRAINT "payment_proof_events_actorUserId_users_id_fk" FOREIGN KEY ("actorUserId") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_cases" ADD CONSTRAINT "warehouse_exception_cases_packageId_packages_id_fk" FOREIGN KEY ("packageId") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_cases" ADD CONSTRAINT "warehouse_exception_cases_originalWarehouseId_warehouses_id_fk" FOREIGN KEY ("originalWarehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_cases" ADD CONSTRAINT "warehouse_exception_cases_observedWarehouseId_warehouses_id_fk" FOREIGN KEY ("observedWarehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_cases" ADD CONSTRAINT "warehouse_exception_cases_responsibleWarehouseId_warehouses_id_fk" FOREIGN KEY ("responsibleWarehouseId") REFERENCES "public"."warehouses"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_cases" ADD CONSTRAINT "warehouse_exception_cases_openedBy_users_id_fk" FOREIGN KEY ("openedBy") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_cases" ADD CONSTRAINT "warehouse_exception_cases_assigneeId_users_id_fk" FOREIGN KEY ("assigneeId") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_events" ADD CONSTRAINT "warehouse_exception_events_caseId_warehouse_exception_cases_id_fk" FOREIGN KEY ("caseId") REFERENCES "public"."warehouse_exception_cases"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "warehouse_exception_events" ADD CONSTRAINT "warehouse_exception_events_actorUserId_users_id_fk" FOREIGN KEY ("actorUserId") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_wishlist_user_product_unique" ON "mall_wishlist_items" USING btree ("userId","productId");
--> statement-breakpoint
CREATE INDEX "v402_wishlist_user_id_idx" ON "mall_wishlist_items" USING btree ("userId","id" DESC NULLS LAST);
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_operation_actor_kind_key_unique" ON "operation_receipts" USING btree ("actor_id","operation_kind","operation_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_proof_shipment_key_unique" ON "payment_proof_events" USING btree ("shipmentId","operationKey") WHERE "payment_proof_events"."shipmentId" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_proof_mall_key_unique" ON "payment_proof_events" USING btree ("mallPaymentId","operationKey") WHERE "payment_proof_events"."mallPaymentId" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_proof_transfer_key_unique" ON "payment_proof_events" USING btree ("bankTransferId","operationKey") WHERE "payment_proof_events"."bankTransferId" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "v402_proof_shipment_history_idx" ON "payment_proof_events" USING btree ("shipmentId","createdAt","id");
--> statement-breakpoint
CREATE INDEX "v402_proof_mall_history_idx" ON "payment_proof_events" USING btree ("mallPaymentId","createdAt","id");
--> statement-breakpoint
CREATE INDEX "v402_proof_transfer_history_idx" ON "payment_proof_events" USING btree ("bankTransferId","createdAt","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_exception_request_unique" ON "warehouse_exception_cases" USING btree ("openedBy","clientRequestId");
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_exception_open_tracking_unique" ON "warehouse_exception_cases" USING btree ("normalizedTracking") WHERE "warehouse_exception_cases"."status" <> 'RESOLVED';
--> statement-breakpoint
CREATE INDEX "v402_exception_queue_idx" ON "warehouse_exception_cases" USING btree ("status","responsibleWarehouseId","createdAt","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_exception_event_request_unique" ON "warehouse_exception_events" USING btree ("actorUserId","clientRequestId");
--> statement-breakpoint
CREATE UNIQUE INDEX "v402_exception_event_revision_unique" ON "warehouse_exception_events" USING btree ("caseId","caseRevision");
--> statement-breakpoint
CREATE INDEX "v402_exception_event_case_idx" ON "warehouse_exception_events" USING btree ("caseId","createdAt","id");
--> statement-breakpoint
ALTER TABLE "line_push_logs" ADD CONSTRAINT "line_push_logs_packageId_packages_id_fk" FOREIGN KEY ("packageId") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "line_push_logs" ADD CONSTRAINT "line_push_logs_claimActivityId_activity_logs_id_fk" FOREIGN KEY ("claimActivityId") REFERENCES "public"."activity_logs"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_claimReviewedBy_users_id_fk" FOREIGN KEY ("claimReviewedBy") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "v402_activity_target_action_idx" ON "activity_logs" USING btree ("targetId","action","createdAt","id");
--> statement-breakpoint
CREATE INDEX "v402_line_package_created_idx" ON "line_push_logs" USING btree ("packageId","createdAt");
--> statement-breakpoint
CREATE INDEX "v402_line_claim_activity_idx" ON "line_push_logs" USING btree ("claimActivityId","userId","createdAt");
--> statement-breakpoint
CREATE INDEX "v402_notifications_visible_idx" ON "notifications" USING btree ("userId","createdAt" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "notifications"."memberHiddenAt" IS NULL;
--> statement-breakpoint
ALTER TABLE "mall_skus" ADD CONSTRAINT "v402_sku_swatch_check" CHECK ("mall_skus"."swatchHex" IS NULL OR ("mall_skus"."swatchHex" ~ '^#[0-9A-F]{6}$' AND length(trim("mall_skus"."color")) > 0));
--> statement-breakpoint
ALTER TABLE "mall_skus" ADD CONSTRAINT "v402_sku_appearance_check" CHECK ("mall_skus"."appearanceSummary" IS NULL OR length(trim("mall_skus"."appearanceSummary")) BETWEEN 1 AND 500);
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "v402_notifications_visibility_check" CHECK ("notifications"."memberVisibilityRevision" >= 0 AND (("notifications"."memberHiddenAt" IS NULL AND "notifications"."memberHideOperationId" IS NULL AND "notifications"."memberUndoUntil" IS NULL) OR ("notifications"."memberHiddenAt" IS NOT NULL AND "notifications"."memberHideOperationId" IS NOT NULL AND "notifications"."memberUndoUntil" IS NOT NULL)));
--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "v402_packages_claim_revision_check" CHECK ("packages"."claimInfoRevision" >= 0);
