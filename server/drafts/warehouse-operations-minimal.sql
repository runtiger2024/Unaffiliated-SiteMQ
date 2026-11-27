-- REVIEW CANDIDATE ONLY. Not executed against production. One new warehouse-only table.
-- Existing customers/packages/shipments/payments/settings are not written by this DDL.
BEGIN;
CREATE TABLE public.warehouse_operations (
 kind text NOT NULL CHECK (kind IN ('CONFIG','INSPECTION','TASK','QUOTE','RECEIPT','PHOTO','PHOTO_INTENT','AUDIT')),
 key text NOT NULL CHECK (length(key) BETWEEN 1 AND 220),
 revision integer NOT NULL CHECK (revision > 0),
 schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version=1),
 shipment_id integer REFERENCES public.shipments(id) ON DELETE RESTRICT,
 package_id integer REFERENCES public.packages(id) ON DELETE RESTRICT,
 owner_id integer REFERENCES public.users(id) ON DELETE RESTRICT,
 warehouse_id integer REFERENCES public.warehouses(id) ON DELETE RESTRICT,
 actor_id integer REFERENCES public.users(id) ON DELETE RESTRICT,
 dto jsonb NOT NULL CHECK (jsonb_typeof(dto)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(kind,key),
 CHECK (kind NOT IN ('TASK','PHOTO','PHOTO_INTENT') OR (shipment_id IS NOT NULL AND package_id IS NOT NULL AND owner_id IS NOT NULL AND warehouse_id IS NOT NULL)),
 CHECK (kind NOT IN ('INSPECTION','QUOTE') OR (shipment_id IS NOT NULL AND owner_id IS NOT NULL AND warehouse_id IS NOT NULL)),
 CHECK (kind<>'CONFIG' OR (key='current' AND shipment_id IS NULL AND package_id IS NULL AND owner_id IS NULL AND warehouse_id IS NULL AND actor_id IS NULL AND (jsonb_typeof(dto->'revision')='number' AND dto->>'revision'=revision::text) IS TRUE)),
 CHECK (kind<>'INSPECTION' OR key=shipment_id::text),
 CHECK (kind<>'TASK' OR (key=shipment_id::text||':'||package_id::text AND dto->>'revision'=revision::text AND jsonb_typeof(dto->'beforePhotoRefs')='array' AND jsonb_typeof(dto->'itemPhotoRefs')='array' AND jsonb_typeof(dto->'afterPhotoRefs')='array') IS TRUE),
 CHECK (kind<>'QUOTE' OR (key=shipment_id::text||':'||(dto->'dto'->>'quoteRevision') AND dto->'dto'->>'digest' ~ '^[a-f0-9]{64}$' AND dto->'dto'->>'state' IN ('AWAITING_ACCEPTANCE','ACCEPTED','SUPERSEDED')) IS TRUE),
 CHECK (kind<>'RECEIPT' OR (actor_id IS NOT NULL AND (jsonb_typeof(dto->'hash')='string' AND dto->>'hash' ~ '^[a-f0-9]{64}$') IS TRUE)),
 CHECK (kind NOT IN ('PHOTO','PHOTO_INTENT') OR (actor_id IS NOT NULL AND (jsonb_typeof(dto->'sha256')='string' AND dto->>'sha256' ~ '^[a-f0-9]{64}$' AND jsonb_typeof(dto->'ref')='string' AND dto->>'ref' ~ '^warehouse-photo:[A-Za-z0-9_-]{16,128}$' AND jsonb_typeof(dto->'objectKey')='string' AND length(dto->>'objectKey') BETWEEN 1 AND 512) IS TRUE)),
 CHECK (kind<>'PHOTO' OR (key=dto->>'ref' AND dto->'providerVerified'='true'::jsonb AND jsonb_typeof(dto->'providerEvidence')='string' AND length(dto->>'providerEvidence')>0) IS TRUE),
 CHECK (kind<>'PHOTO_INTENT' OR (jsonb_typeof(dto->'id')='string' AND dto->>'id' ~ '^[a-f0-9]{64}$' AND jsonb_typeof(dto->'operationKey')='string' AND dto->>'operationKey' ~ '^[A-Za-z0-9_-]{16,120}$' AND key=actor_id::text||':'||(dto->>'operationKey') AND jsonb_typeof(dto->'outcome')='string' AND dto->>'outcome' IN ('INTENT_ONLY','PUT_CONFIRMED','PUT_UNKNOWN','METADATA_UNKNOWN')) IS TRUE)
);
CREATE INDEX warehouse_operations_subject ON public.warehouse_operations(shipment_id,kind,revision DESC);
CREATE INDEX warehouse_operations_package ON public.warehouse_operations(package_id,kind);
CREATE FUNCTION public.warehouse_operations_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE s public.shipments%ROWTYPE; p public.packages%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'warehouse evidence cannot be deleted'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.kind IN ('RECEIPT','INSPECTION','PHOTO','AUDIT') THEN RAISE EXCEPTION 'warehouse evidence append only'; END IF;
  IF NEW.kind IS DISTINCT FROM OLD.kind OR NEW.key IS DISTINCT FROM OLD.key OR NEW.shipment_id IS DISTINCT FROM OLD.shipment_id OR NEW.package_id IS DISTINCT FROM OLD.package_id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id OR NEW.actor_id IS DISTINCT FROM OLD.actor_id OR NEW.schema_version IS DISTINCT FROM OLD.schema_version OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.revision IS DISTINCT FROM OLD.revision+1 THEN RAISE EXCEPTION 'warehouse CAS binding immutable'; END IF;
  IF OLD.kind='TASK' AND (((NEW.dto->'beforePhotoRefs') @> (OLD.dto->'beforePhotoRefs')) AND ((NEW.dto->'itemPhotoRefs') @> (OLD.dto->'itemPhotoRefs')) AND ((NEW.dto->'afterPhotoRefs') @> (OLD.dto->'afterPhotoRefs'))) IS NOT TRUE THEN RAISE EXCEPTION 'warehouse task photo evidence cannot be removed'; END IF;
  IF OLD.kind='QUOTE' THEN
   IF (NEW.dto #- '{dto,state}' #- '{dto,acceptedAt}') IS DISTINCT FROM (OLD.dto #- '{dto,state}' #- '{dto,acceptedAt}') THEN RAISE EXCEPTION 'warehouse quote economic evidence immutable'; END IF;
   IF NOT (OLD.dto->'dto'->>'state'='AWAITING_ACCEPTANCE' AND NEW.dto->'dto'->>'state' IN ('ACCEPTED','SUPERSEDED')) IS TRUE THEN RAISE EXCEPTION 'warehouse quote terminal state immutable'; END IF;
  END IF;
  IF OLD.kind='PHOTO_INTENT' THEN
   IF (NEW.dto-'outcome') IS DISTINCT FROM (OLD.dto-'outcome') THEN RAISE EXCEPTION 'photo original intent identity immutable'; END IF;
   IF NOT ((NEW.dto->>'outcome') IS NOT DISTINCT FROM (OLD.dto->>'outcome') OR (OLD.dto->>'outcome'='INTENT_ONLY' AND NEW.dto->>'outcome' IN ('PUT_CONFIRMED','PUT_UNKNOWN')) OR (OLD.dto->>'outcome'='PUT_CONFIRMED' AND NEW.dto->>'outcome'='METADATA_UNKNOWN')) THEN RAISE EXCEPTION 'photo intent outcome transition invalid'; END IF;
  END IF;
 END IF;
 IF NEW.kind IN ('INSPECTION','TASK','QUOTE','PHOTO','PHOTO_INTENT') THEN
  SELECT * INTO s FROM public.shipments WHERE id=NEW.shipment_id FOR SHARE;
  IF NOT FOUND OR s."userId" IS DISTINCT FROM NEW.owner_id OR s."warehouseId" IS DISTINCT FROM NEW.warehouse_id THEN RAISE EXCEPTION 'warehouse shipment owner/scope binding mismatch'; END IF;
 END IF;
 IF NEW.kind IN ('TASK','PHOTO','PHOTO_INTENT') THEN
  SELECT * INTO p FROM public.packages WHERE id=NEW.package_id FOR SHARE;
  IF NOT FOUND OR p."shipmentId" IS DISTINCT FROM NEW.shipment_id OR p."userId" IS DISTINCT FROM NEW.owner_id OR p."warehouseId" IS DISTINCT FROM NEW.warehouse_id THEN RAISE EXCEPTION 'warehouse original package binding mismatch'; END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.kind IN ('PHOTO','PHOTO_INTENT') THEN
  PERFORM pg_advisory_xact_lock(170725,5);
  IF NEW.kind='PHOTO_INTENT' THEN
   IF (NEW.dto->>'outcome') IS DISTINCT FROM 'INTENT_ONLY' THEN RAISE EXCEPTION 'photo intent must precede provider put'; END IF;
   IF EXISTS (SELECT 1 FROM public.warehouse_operations i WHERE i.kind='PHOTO_INTENT' AND (i.dto->>'id'=NEW.dto->>'id' OR i.dto->>'ref'=NEW.dto->>'ref' OR i.dto->>'objectKey'=NEW.dto->>'objectKey') AND i.key<>NEW.key) THEN RAISE EXCEPTION 'photo original object intent already reserved'; END IF;
  ELSE
   IF NOT EXISTS (SELECT 1 FROM public.warehouse_operations i WHERE i.kind='PHOTO_INTENT' AND i.dto->>'ref'=NEW.dto->>'ref' AND i.dto->>'objectKey'=NEW.dto->>'objectKey' AND i.dto->>'sha256'=NEW.dto->>'sha256' AND i.dto->>'outcome'='PUT_CONFIRMED' AND i.shipment_id=NEW.shipment_id AND i.package_id=NEW.package_id AND i.owner_id=NEW.owner_id AND i.warehouse_id=NEW.warehouse_id AND i.actor_id=NEW.actor_id) THEN RAISE EXCEPTION 'photo requires original confirmed provider intent'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER warehouse_operations_guard BEFORE INSERT OR UPDATE OR DELETE ON public.warehouse_operations FOR EACH ROW EXECUTE FUNCTION public.warehouse_operations_guard();
COMMENT ON TABLE public.warehouse_operations IS 'warehouse-operations-v1; one-table CAS/task/quote/photo intent evidence; no automatic migration or financial approval';
-- New objects only: no PUBLIC direct access or direct invocation of the trigger function.
REVOKE ALL ON TABLE public.warehouse_operations FROM PUBLIC;
REVOKE ALL ON FUNCTION public.warehouse_operations_guard() FROM PUBLIC;
-- Owner runpiggy_db_user retains its owner rights; no other role grants are changed.
COMMIT;
