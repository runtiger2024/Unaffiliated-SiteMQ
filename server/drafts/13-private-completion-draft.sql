-- DRAFT ONLY: NOT applied to production, no startup migration. Requires existing private verification/warehouse/mall tables.
BEGIN;
CREATE TABLE private_identity_manual_registry (
 id text PRIMARY KEY, application_id text NOT NULL, application_revision integer NOT NULL CHECK(application_revision>=0), round integer NOT NULL CHECK(round>0),
 owner_id integer NOT NULL REFERENCES users(id), actor_id integer NOT NULL REFERENCES users(id), operation_key text NOT NULL,
 request_hash text NOT NULL, reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 5 AND 500), subject_key text NOT NULL, key_version text NOT NULL CHECK(key_version<>'UNKNOWN'),
 encrypted_payload jsonb NOT NULL CHECK(jsonb_typeof(encrypted_payload)='object' AND encrypted_payload->>'version' IS NOT NULL AND encrypted_payload->>'tag' IS NOT NULL),
 result jsonb NOT NULL, occurred_at timestamptz NOT NULL, UNIQUE(actor_id,operation_key), UNIQUE(application_id,application_revision), CHECK(actor_id<>owner_id),
 CHECK(NOT (result ? 'identityNumber') AND NOT (result ? 'fullName') AND NOT (result ? 'bankAccount'))
);
CREATE TRIGGER private_identity_manual_registry_immutable BEFORE UPDATE OR DELETE ON private_identity_manual_registry FOR EACH ROW EXECUTE FUNCTION private_verification_append_only();
CREATE TABLE private_mall_purchase_source_anchors (
 order_id integer NOT NULL REFERENCES mall_orders(id), owner_id integer NOT NULL REFERENCES users(id), payment_id integer NOT NULL REFERENCES mall_payments(id),
 proof_event_id integer NOT NULL REFERENCES payment_proof_events(id), application_id text NOT NULL, application_revision integer NOT NULL CHECK(application_revision>=0),
 evidence_reference text PRIMARY KEY REFERENCES private_verification_claim_facts(evidence_reference), subject_key text NOT NULL, key_version text NOT NULL CHECK(key_version<>'UNKNOWN'),
 UNIQUE(application_id,application_revision)
);
CREATE TRIGGER private_mall_purchase_source_immutable BEFORE UPDATE OR DELETE ON private_mall_purchase_source_anchors FOR EACH ROW EXECUTE FUNCTION private_verification_append_only();
CREATE TABLE private_identity_source_bindings (
 application_id text NOT NULL, application_revision integer NOT NULL CHECK(application_revision>=0), owner_id integer NOT NULL REFERENCES users(id),
 purchase_reference text NOT NULL, payment_id integer NOT NULL, proof_event_id integer NOT NULL REFERENCES payment_proof_events(id),
 evidence_reference text NOT NULL UNIQUE REFERENCES private_verification_claim_facts(evidence_reference),source_kind text NOT NULL CHECK(source_kind IN ('MANUAL','SIGNED_HTTPS')),
 PRIMARY KEY(application_id,application_revision)
);
CREATE TRIGGER private_identity_source_binding_immutable BEFORE UPDATE OR DELETE ON private_identity_source_bindings FOR EACH ROW EXECUTE FUNCTION private_verification_append_only();
CREATE TABLE warehouse_photo_cleanup_schema(id integer PRIMARY KEY CHECK(id=1),version integer NOT NULL CHECK(version=1));
INSERT INTO warehouse_photo_cleanup_schema VALUES(1,1);
CREATE TABLE warehouse_photo_cleanup_queue (
 id text PRIMARY KEY, operation_key text NOT NULL CHECK(operation_key ~ '^[A-Za-z0-9_-]{16,120}$'),
 ref text NOT NULL UNIQUE CHECK(ref ~ '^warehouse-photo:[A-Za-z0-9_-]{16,128}$'),object_key text NOT NULL UNIQUE CHECK(object_key ~ '^private-verification/warehouse/[0-9]+/[0-9]+/[A-Za-z0-9_-]+$'),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),shipment_id integer NOT NULL REFERENCES shipments(id),package_id integer NOT NULL REFERENCES packages(id),
 warehouse_id integer NOT NULL REFERENCES warehouses(id),owner_id integer NOT NULL REFERENCES users(id),actor_id integer NOT NULL REFERENCES users(id),
 state text NOT NULL CHECK(state IN ('PENDING','LEASED','REFERENCED','RETRY','UNKNOWN','DELETED')),
 upload_outcome text NOT NULL DEFAULT 'INTENT_ONLY' CHECK(upload_outcome IN ('INTENT_ONLY','PUT_CONFIRMED','PUT_UNKNOWN','METADATA_UNKNOWN')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz NOT NULL,lease_token text,lease_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(actor_id,operation_key),
 CHECK((state='LEASED' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) OR (state<>'LEASED' AND lease_token IS NULL AND lease_until IS NULL))
);
CREATE INDEX warehouse_photo_cleanup_due ON warehouse_photo_cleanup_queue(next_attempt_at,id) WHERE state IN ('PENDING','LEASED','RETRY','UNKNOWN');
CREATE TABLE warehouse_photo_cleanup_audit(id text PRIMARY KEY,intent_id text NOT NULL REFERENCES warehouse_photo_cleanup_queue(id),outcome text NOT NULL,occurred_at timestamptz NOT NULL);
CREATE TRIGGER warehouse_photo_cleanup_audit_immutable BEFORE UPDATE OR DELETE ON warehouse_photo_cleanup_audit FOR EACH ROW EXECUTE FUNCTION private_verification_append_only();
CREATE FUNCTION warehouse_photo_intent_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.id<>OLD.id OR NEW.operation_key<>OLD.operation_key OR NEW.ref<>OLD.ref OR NEW.object_key<>OLD.object_key OR NEW.sha256<>OLD.sha256 OR NEW.shipment_id<>OLD.shipment_id OR NEW.package_id<>OLD.package_id OR NEW.warehouse_id<>OLD.warehouse_id OR NEW.owner_id<>OLD.owner_id OR NEW.actor_id<>OLD.actor_id THEN RAISE EXCEPTION 'photo intent binding immutable'; END IF;
 IF OLD.state IN ('DELETED','REFERENCED') AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'terminal photo intent immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER warehouse_photo_intent_guard BEFORE UPDATE ON warehouse_photo_cleanup_queue FOR EACH ROW EXECUTE FUNCTION warehouse_photo_intent_guard();
CREATE FUNCTION warehouse_photo_require_live_intent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE q warehouse_photo_cleanup_queue%ROWTYPE;
BEGIN
 -- All source upload writers use same warehouse advisory lock; row locking prevents late commits after delete.
 PERFORM pg_advisory_xact_lock(170725,5);
 SELECT * INTO q FROM warehouse_photo_cleanup_queue WHERE object_key=NEW.object_key FOR UPDATE;
 -- Existing historical photos are untouched. Only this round managed namespace requires a reserved intent.
 IF NOT FOUND THEN RAISE EXCEPTION 'photo upload requires durable intent'; END IF;
 IF q.state NOT IN ('PENDING','REFERENCED') OR q.upload_outcome<>'PUT_CONFIRMED' OR q.ref<>NEW.ref OR q.sha256<>NEW.sha256 OR q.package_id<>NEW.package_id OR q.warehouse_id<>NEW.warehouse_id OR q.actor_id<>NEW.actor_id THEN RAISE EXCEPTION 'photo intent not usable; query original receipt'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER warehouse_photo_require_live_intent BEFORE INSERT ON warehouse_operation_photos FOR EACH ROW EXECUTE FUNCTION warehouse_photo_require_live_intent();
-- Registry/source anchors/audit: service-only SELECT/INSERT; no customer role direct writes.
-- Queue: service-only SELECT/INSERT/UPDATE; no DELETE. IAM: bucket policy read, scoped Put/Get/DeleteObject and ListBucket for absence HEAD.
-- Role names/grants/RLS and actual IAM still need authorized deployment inputs; these comments do not grant permissions.
COMMIT;
