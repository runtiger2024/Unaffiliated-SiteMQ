-- DRAFT ONLY. Not a startup/migration script. Formal roles/grants/RLS need separate approval.
-- Depends on existing shipments, users, warehouses. Synthetic fixture MAY apply to isolated Unix-socket PG.
BEGIN;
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
COMMIT;
