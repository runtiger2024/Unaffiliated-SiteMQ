-- Candidate only. Never startup migration; requires separate exact authorization.
-- Apply once in the canonical application schema. No historical backfill/balance adjustment.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;
CREATE TABLE public.cash_wallet_operations (
  id uuid PRIMARY KEY,
  kind text NOT NULL,
  user_id integer NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  wallet_id integer NOT NULL REFERENCES public.wallets(id) ON DELETE RESTRICT,
  actor_id integer NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  operation_key varchar(128) NOT NULL,
  request_hash varchar(64) NOT NULL,
  amount_cents bigint NOT NULL,
  balance_before_cents bigint NOT NULL,
  balance_after_cents bigint NOT NULL,
  source_key text,
  shipment_id integer NOT NULL REFERENCES public.shipments(id) ON DELETE RESTRICT,
  payment_id integer NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  reverses_operation_id uuid REFERENCES public.cash_wallet_operations(id) ON DELETE RESTRICT,
  legacy_transaction_id integer REFERENCES public.transactions(id) ON DELETE RESTRICT,
  evidence jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cash_ops_kind_fields_check CHECK (
    (kind='OVERPAYMENT_CREDIT' AND source_key IS NOT NULL AND source_key ~ '^[a-f0-9]{64}$' AND reverses_operation_id IS NULL)
    OR (kind='SHIPMENT_APPLY' AND source_key IS NULL AND reverses_operation_id IS NULL)
    OR (kind='SHIPMENT_RELEASE' AND source_key IS NULL AND reverses_operation_id IS NOT NULL AND reverses_operation_id<>id)
  ),
  CONSTRAINT cash_ops_key_hash_check CHECK (operation_key ~ '^[A-Za-z0-9_-]{8,128}$' AND request_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT cash_ops_positive_ids_check CHECK (user_id>0 AND wallet_id>0 AND actor_id>0 AND shipment_id>0 AND payment_id>0 AND (legacy_transaction_id IS NULL OR legacy_transaction_id>0)),
  CONSTRAINT cash_ops_amount_balance_check CHECK (
    amount_cents BETWEEN 1 AND 999999999999
    AND balance_before_cents BETWEEN 0 AND 999999999999
    AND balance_after_cents BETWEEN 0 AND 999999999999
    AND ((kind='SHIPMENT_APPLY' AND balance_before_cents-amount_cents=balance_after_cents)
      OR (kind IN ('OVERPAYMENT_CREDIT','SHIPMENT_RELEASE') AND balance_before_cents+amount_cents=balance_after_cents))
  ),
  CONSTRAINT cash_ops_json_check CHECK (jsonb_typeof(evidence)='object' AND jsonb_typeof(result)='object'),
  CONSTRAINT cash_ops_credit_transfer_check CHECK (kind<>'OVERPAYMENT_CREDIT' OR (
    evidence->'source'->>'bankTransferId' IS NOT NULL
    AND evidence->'source'->>'bankTransferId' ~ '^[1-9][0-9]{0,9}$'
    AND evidence->'attestation'->>'legacyCreditReviewReference' IS NOT NULL
    AND length(btrim(evidence->'attestation'->>'legacyCreditReviewReference')) BETWEEN 1 AND 256
  ))
);
CREATE UNIQUE INDEX cash_ops_actor_key_unique ON public.cash_wallet_operations(actor_id,operation_key);
CREATE UNIQUE INDEX cash_ops_credit_source_unique ON public.cash_wallet_operations(source_key) WHERE kind='OVERPAYMENT_CREDIT';
-- One approved original transfer may settle its whole remainder only once, even after input scope/reference alias changes.
CREATE UNIQUE INDEX cash_ops_credit_transfer_unique ON public.cash_wallet_operations((evidence->'source'->>'bankTransferId')) WHERE kind='OVERPAYMENT_CREDIT';
CREATE UNIQUE INDEX cash_ops_apply_shipment_unique ON public.cash_wallet_operations(shipment_id) WHERE kind='SHIPMENT_APPLY';
CREATE UNIQUE INDEX cash_ops_release_apply_unique ON public.cash_wallet_operations(reverses_operation_id) WHERE kind='SHIPMENT_RELEASE';
CREATE UNIQUE INDEX cash_ops_legacy_unique ON public.cash_wallet_operations(legacy_transaction_id) WHERE legacy_transaction_id IS NOT NULL;
CREATE INDEX cash_ops_owner_created_idx ON public.cash_wallet_operations(user_id,created_at DESC,id DESC);
CREATE FUNCTION public.cash_wallet_operations_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'CASH_OPERATION_IMMUTABLE' USING ERRCODE='55000';
END;
$$;
CREATE TRIGGER cash_wallet_operations_immutable_row BEFORE UPDATE OR DELETE ON public.cash_wallet_operations FOR EACH ROW EXECUTE FUNCTION public.cash_wallet_operations_immutable();
CREATE TRIGGER cash_wallet_operations_immutable_truncate BEFORE TRUNCATE ON public.cash_wallet_operations FOR EACH STATEMENT EXECUTE FUNCTION public.cash_wallet_operations_immutable();
REVOKE ALL ON TABLE public.cash_wallet_operations FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cash_wallet_operations_immutable() FROM PUBLIC;
COMMENT ON TABLE public.cash_wallet_operations IS 'Append-only exact incremental cash ledger. Wallet balance remains available-balance authority. No legacy credit auto-identification.';
COMMIT;
