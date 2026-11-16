-- V397 MANUAL ONLY. Not in drizzle journal/startup ensure. Never apply from a service.
-- Separate authorisation required; this file's existence is NOT production authorisation.
-- Controlled CLI must use a SINGLE connection: BEGIN; SET LOCAL guards; run file; COMMIT.
-- Isolated target also requires parent-owned v394:test-global advisory lock and dedicated local QA URL.
-- No seeds/backfill/reprice/renumber/notifications/provider calls/extensions.
DO $$ BEGIN
  IF current_setting('v397.migration_authorized', true) IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'V397 explicit manual authorisation required';
  END IF;
  IF current_setting('v397.migration_target', true) IS NULL OR current_setting('v397.migration_target', true) NOT IN ('isolated','production') THEN
    RAISE EXCEPTION 'V397 explicit migration target required';
  END IF;
  IF current_setting('v397.migration_target', true) = 'production' AND current_setting('v397.production_authorized', true) IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'V397 separate production approval required';
  END IF;
  IF current_setting('v397.migration_target', true) = 'isolated' AND (current_database() <> 'v394_qa' OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR inet_server_port() <> 5432) THEN
    RAISE EXCEPTION 'V397 refuses non-local isolated target';
  END IF;
  IF to_regclass('public.mall_skus') IS NULL OR to_regclass('public.mall_order_items') IS NULL THEN
    RAISE EXCEPTION 'V394 schema prerequisite missing';
  END IF;
END $$;
SELECT pg_advisory_xact_lock(397, 1);
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE mall_products ADD COLUMN "youtubeUrl" text;
ALTER TABLE mall_products ADD CONSTRAINT "mallProducts_youtube_check" CHECK ("youtubeUrl" IS NULL OR "youtubeUrl" ~ '^https://www[.]youtube[.]com/watch[?]v=[A-Za-z0-9_-]{11}$');
-- Only relax nullability for NEW pure warehouse snapshots; preserve every historical JSON value.
ALTER TABLE mall_orders ALTER COLUMN "recipientSnapshot" DROP NOT NULL;
ALTER TABLE mall_fulfillment_groups ALTER COLUMN "recipientSnapshot" DROP NOT NULL;
ALTER TABLE mall_orders ADD COLUMN "memberSnapshot" json, ADD COLUMN "pricingConfirmedAt" timestamptz, ADD COLUMN "pricingTokenHash" varchar(64);
ALTER TABLE mall_fulfillment_groups ADD COLUMN revision integer NOT NULL DEFAULT 1;
ALTER TABLE mall_fulfillment_groups ADD CONSTRAINT "mallGroups_revision_check" CHECK (revision > 0);
ALTER TABLE mall_order_items ADD COLUMN revision integer NOT NULL DEFAULT 1,
  ADD COLUMN "progressStatus" varchar(32), ADD COLUMN "orderedAt" timestamptz, ADD COLUMN "makingAt" timestamptz,
  ADD COLUMN "chinaInTransitAt" timestamptz, ADD COLUMN "warehouseArrivedAt" timestamptz,
  ADD COLUMN "directTwInTransitAt" timestamptz, ADD COLUMN "deliveredTwAt" timestamptz, ADD COLUMN "warehouseScannedAt" timestamptz;
ALTER TABLE mall_order_items ADD CONSTRAINT "mallItems_revision_check" CHECK (revision > 0),
  ADD CONSTRAINT "mallItems_progress_check" CHECK ("progressStatus" IS NULL OR ("deliveryMode"='WAREHOUSE' AND "progressStatus" IN ('ORDERED','MAKING','CHINA_IN_TRANSIT','WAREHOUSE_ARRIVED')) OR ("deliveryMode"='DIRECT_TW' AND "progressStatus" IN ('ORDERED','MAKING','DIRECT_TW_IN_TRANSIT','DELIVERED_TW'))),
  ADD CONSTRAINT "mallItems_progress_evidence_check" CHECK ("progressStatus" IS NULL OR ("orderedAt" IS NOT NULL AND ("progressStatus" NOT IN ('MAKING','CHINA_IN_TRANSIT','WAREHOUSE_ARRIVED','DIRECT_TW_IN_TRANSIT','DELIVERED_TW') OR "makingAt" IS NOT NULL) AND ("progressStatus"<>'CHINA_IN_TRANSIT' OR "chinaInTransitAt" IS NOT NULL) AND ("progressStatus"<>'WAREHOUSE_ARRIVED' OR "warehouseArrivedAt" IS NOT NULL) AND ("progressStatus"<>'DIRECT_TW_IN_TRANSIT' OR "directTwInTransitAt" IS NOT NULL) AND ("progressStatus"<>'DELIVERED_TW' OR "deliveredTwAt" IS NOT NULL))),
  ADD CONSTRAINT "mallItems_progress_dates_check" CHECK (
    ("makingAt" IS NULL OR ("orderedAt" IS NOT NULL AND "makingAt">="orderedAt")) AND
    ("chinaInTransitAt" IS NULL OR ("makingAt" IS NOT NULL AND "chinaInTransitAt">="makingAt")) AND
    ("warehouseArrivedAt" IS NULL OR ("chinaInTransitAt" IS NOT NULL AND "warehouseArrivedAt">="chinaInTransitAt")) AND
    ("directTwInTransitAt" IS NULL OR ("makingAt" IS NOT NULL AND "directTwInTransitAt">="makingAt")) AND
    ("deliveredTwAt" IS NULL OR ("directTwInTransitAt" IS NOT NULL AND "deliveredTwAt">="directTwInTransitAt")) AND
    ("deliveryMode"<>'DIRECT_TW' OR ("chinaInTransitAt" IS NULL AND "warehouseArrivedAt" IS NULL AND "warehouseScannedAt" IS NULL AND "packageId" IS NULL)) AND
    ("deliveryMode"<>'WAREHOUSE' OR ("directTwInTransitAt" IS NULL AND "deliveredTwAt" IS NULL)));
CREATE INDEX "mallItems_progress_idx" ON mall_order_items ("progressStatus","warehouseId");

ALTER TABLE shipments ADD COLUMN revision integer NOT NULL DEFAULT 1, ADD COLUMN "deliveredAt" timestamptz,
  ADD COLUMN "completedAt" timestamptz, ADD COLUMN "completedBy" integer REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN "completedByRole" varchar(16), ADD COLUMN "completionRequestKey" varchar(128);
ALTER TABLE shipments ADD CONSTRAINT "shipments_revision_check" CHECK (revision>0),
  ADD CONSTRAINT "shipments_completion_check" CHECK (
    ("completedAt" IS NULL AND "completedBy" IS NULL AND "completedByRole" IS NULL AND "completionRequestKey" IS NULL) OR
    ("completedAt" IS NOT NULL AND "completedBy" IS NOT NULL AND "completedByRole" IS NOT NULL AND "completedByRole" IN ('MEMBER','STAFF') AND "completionRequestKey" IS NOT NULL AND status='DELIVERED' AND "deliveredAt" IS NOT NULL AND "completedAt">="deliveredAt"));
CREATE INDEX "shipments_completion_idx" ON shipments ("userId","completedAt");
ALTER TABLE shipment_status_events ADD COLUMN "dedupeKey" varchar(128), ADD COLUMN "shipmentRevision" integer, ADD COLUMN action varchar(32);
CREATE UNIQUE INDEX "shipmentStatusEvents_shipment_dedupe_unique" ON shipment_status_events ("shipmentId","dedupeKey");

CREATE TABLE mall_promotions (
  id serial PRIMARY KEY, "skuId" integer NOT NULL REFERENCES mall_skus(id) ON DELETE RESTRICT,
  "deliveryMode" varchar(16) NOT NULL, type varchar(16) NOT NULL, value numeric(16,4) NOT NULL,
  "startsAt" timestamptz NOT NULL, "endsAt" timestamptz NOT NULL, "isEnabled" boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1, "createdBy" integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  "updatedBy" integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT, reason text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mallPromotions_period_revision_check" CHECK ("startsAt"<"endsAt" AND revision>0 AND length(trim(reason))>0),
  CONSTRAINT "mallPromotions_delivery_check" CHECK ("deliveryMode" IN ('WAREHOUSE','DIRECT_TW')),
  CONSTRAINT "mallPromotions_type_value_check" CHECK (value>0 AND ((type='PERCENT_OFF' AND value<100) OR (type IN ('DIRECT_PRICE','AMOUNT_OFF') AND value<=999999999999.99 AND value=round(value,2)))),
  -- Native range operators only. Singleton SKU/delivery ranges replace btree equality.
  CONSTRAINT "mallPromotions_no_overlap" EXCLUDE USING gist (
    int8range("skuId"::bigint,"skuId"::bigint,'[]') WITH &&,
    int4range(CASE "deliveryMode" WHEN 'WAREHOUSE' THEN 1 ELSE 2 END, CASE "deliveryMode" WHEN 'WAREHOUSE' THEN 1 ELSE 2 END,'[]') WITH &&,
    tstzrange("startsAt","endsAt",'[)') WITH &&
  ) WHERE ("isEnabled")
);
CREATE INDEX "mallPromotions_sku_delivery_period_idx" ON mall_promotions ("skuId","deliveryMode","startsAt","endsAt");

CREATE TABLE mall_sku_costs (
  "skuId" integer PRIMARY KEY REFERENCES mall_skus(id) ON DELETE RESTRICT,
  "productCostCny" numeric(16,4), "chinaFreightCny" numeric(16,4), "reinforcementCny" numeric(16,4), "taiwanFreightTwd" numeric(16,4), "exchangeRate" numeric(18,8),
  "rateSource" varchar(256), "rateAsOf" timestamptz, revision integer NOT NULL DEFAULT 1,
  "createdBy" integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT, "updatedBy" integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT, reason text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mallSkuCosts_amount_check" CHECK (("productCostCny" IS NULL OR "productCostCny" BETWEEN 0 AND 999999999999.9999) AND ("chinaFreightCny" IS NULL OR "chinaFreightCny" BETWEEN 0 AND 999999999999.9999) AND ("reinforcementCny" IS NULL OR "reinforcementCny" BETWEEN 0 AND 999999999999.9999) AND ("taiwanFreightTwd" IS NULL OR "taiwanFreightTwd" BETWEEN 0 AND 999999999999.9999) AND ("exchangeRate" IS NULL OR "exchangeRate">0 AND "exchangeRate"<=9999999999.99999999)),
  CONSTRAINT "mallSkuCosts_revision_check" CHECK (revision>0 AND length(trim(reason))>0)
);
CREATE TABLE mall_order_number_counters (
  "taipeiMinute" varchar(12) PRIMARY KEY, "lastSequence" bigint NOT NULL, "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mallOrderNumberCounters_format_check" CHECK ("taipeiMinute" ~ '^[0-9]{12}$' AND "lastSequence">0)
);
CREATE TABLE mall_invoice_intents (
  id serial PRIMARY KEY, "orderId" integer NOT NULL REFERENCES mall_orders(id) ON DELETE RESTRICT,
  "invoiceId" integer REFERENCES invoices(id) ON DELETE RESTRICT, "orderKey" varchar(128) NOT NULL, "merchantIdentity" varchar(128) NOT NULL,
  payload json NOT NULL, "payloadHash" varchar(64) NOT NULL, state varchar(32) NOT NULL DEFAULT 'PREPARED', revision integer NOT NULL DEFAULT 1,
  "preparedBy" integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT, "preparedAt" timestamptz NOT NULL DEFAULT now(), "attemptedAt" timestamptz, "confirmedAt" timestamptz, "lastError" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mallInvoiceIntents_identity_check" CHECK ("orderKey"='MALL-'||"orderId"::text AND length(trim("merchantIdentity"))>0 AND "payloadHash" ~ '^[a-f0-9]{64}$' AND revision>0),
  CONSTRAINT "mallInvoiceIntents_state_check" CHECK (state IN ('PREPARED','SENDING','UNKNOWN','CONFIRMED','REJECTED','NOT_SENT','FINANCE_REQUIRED'))
);
CREATE UNIQUE INDEX "mallInvoiceIntents_order_unique" ON mall_invoice_intents ("orderId");
CREATE UNIQUE INDEX "mallInvoiceIntents_invoice_unique" ON mall_invoice_intents ("invoiceId");
CREATE UNIQUE INDEX "mallInvoiceIntents_merchant_key_unique" ON mall_invoice_intents ("merchantIdentity","orderKey");

-- DB-level first-actor/history protection, including legacy status writers.
CREATE FUNCTION v397_guard_shipment_completion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF OLD."completedAt" IS NOT NULL AND (
    NEW.status IS DISTINCT FROM OLD.status OR NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."completedAt" IS DISTINCT FROM OLD."completedAt" OR
    NEW."completedBy" IS DISTINCT FROM OLD."completedBy" OR NEW."completedByRole" IS DISTINCT FROM OLD."completedByRole" OR
    NEW."completionRequestKey" IS DISTINCT FROM OLD."completionRequestKey" OR NEW."deliveredAt" IS DISTINCT FROM OLD."deliveredAt" OR
    NEW."totalCost" IS DISTINCT FROM OLD."totalCost" OR NEW."paymentProof" IS DISTINCT FROM OLD."paymentProof" OR
    NEW."paymentMethod" IS DISTINCT FROM OLD."paymentMethod" OR NEW."paymentSurcharge" IS DISTINCT FROM OLD."paymentSurcharge" OR
    NEW."warehouseId" IS DISTINCT FROM OLD."warehouseId" OR NEW."sourceOrderId" IS DISTINCT FROM OLD."sourceOrderId" OR
    NEW."sourceOrderItemId" IS DISTINCT FROM OLD."sourceOrderItemId" OR NEW."trackingNumberTW" IS DISTINCT FROM OLD."trackingNumberTW" OR
    NEW."containerDate" IS DISTINCT FROM OLD."containerDate" OR NEW."loadingDate" IS DISTINCT FROM OLD."loadingDate") THEN
    RAISE EXCEPTION 'SHIPMENT_COMPLETION_IMMUTABLE';
  END IF;
  IF NEW."deliveredAt" IS DISTINCT FROM OLD."deliveredAt" AND OLD."deliveredAt" IS NOT NULL THEN RAISE EXCEPTION 'SHIPMENT_DELIVERED_AT_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER v397_shipment_completion_guard BEFORE UPDATE ON shipments FOR EACH ROW EXECUTE FUNCTION v397_guard_shipment_completion();
CREATE FUNCTION v397_guard_invoice_intent() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW."orderId" IS DISTINCT FROM OLD."orderId" OR NEW."orderKey" IS DISTINCT FROM OLD."orderKey" OR NEW."merchantIdentity" IS DISTINCT FROM OLD."merchantIdentity" OR NEW.payload::text IS DISTINCT FROM OLD.payload::text OR NEW."payloadHash" IS DISTINCT FROM OLD."payloadHash" OR NEW."preparedBy" IS DISTINCT FROM OLD."preparedBy" OR NEW."preparedAt" IS DISTINCT FROM OLD."preparedAt" THEN
    RAISE EXCEPTION 'MALL_INVOICE_INTENT_IMMUTABLE';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER v397_invoice_intent_guard BEFORE UPDATE ON mall_invoice_intents FOR EACH ROW EXECUTE FUNCTION v397_guard_invoice_intent();
