import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import * as sourceSchema from '../drizzle/schema';

/** Offline only. No env, network, DB connection, schema apply or feature writer. */
export type CatalogRelation = {
  schema: string; name: string; kind: string; owner: string; rls: boolean; forceRls: boolean;
  columns: { name: string; type: string; notNull: boolean }[];
  indexes: { name: string; unique: boolean; valid: boolean; ready: boolean; definition: string }[];
  constraints: { name: string; type: string; validated: boolean; definition: string }[];
  effectivePrivileges: Record<string, boolean>;
};
export type ReleaseCatalog = {
  formatVersion: number; evidenceKind: string; observedAt: string;
  target: { database: string; role: string; schema: string; searchPath: string; resolvedSearchPath: string[]; serverVersion: string };
  schemas: { nspname: string; effective_usage: boolean; effective_create: boolean; acl: { grantee: string; privilege: string }[] }[];
  relations: CatalogRelation[]; customerRowsRead: boolean; writes: number;
};
export const release07FeatureFlags = Object.freeze([
  'agentSubscriptionsEnabled', 'agentSubscriptionFinancialStageApproved', 'agentSubscriptionSchemaVersion',
  'agentRewardsEnabled', 'agentRewardFinancialStageApproved', 'agentRewardsSchemaVersion', 'agentRewardBusinessBridgeApproved',
  'privateVerificationSourceAnchorApproved', 'inviteCampaignEnabled', 'inviteCampaignCommerceIntegrated',
  'inviteCampaignSchemaVersion', 'inviteCampaignCoreSchemaVersion', 'inviteCampaignFinancialStageApproved',
  'transportProtectionDraftSchemaVersion',
]);
export const release07RequiredNewTables = Object.freeze({
  originalFirstDeparture: ['warehouse_picking_tasks', 'warehouse_picking_receipts', 'warehouse_picking_audit'],
  private: ['private_verification_schema', 'private_verification_entities', 'private_verification_audit', 'private_verification_claim_facts', 'private_identity_manual_registry', 'private_identity_source_bindings', 'private_mall_purchase_source_anchors', 'private_verification_purchase_anchors'],
  cleanup: ['private_verification_cleanup_control', 'private_verification_cleanup_runs', 'warehouse_photo_cleanup_schema', 'warehouse_photo_cleanup_queue', 'warehouse_photo_cleanup_audit'],
  subscriptions: ['agent_subscription_schema', 'agent_subscription_purchases', 'agent_subscription_events', 'agent_subscription_periods', 'agent_subscription_receipts'],
  rewards: ['agent_rewards_schema', 'agent_reward_sources', 'agent_reward_ledger', 'agent_reward_cases', 'agent_reward_receipts', 'agent_reward_preferences', 'agent_reward_bank_references', 'agent_reward_batches', 'agent_reward_consumptions', 'agent_reward_trusted_events', 'agent_reward_invitation_links', 'agent_reward_shipping_authorizations', 'agent_reward_spend_allocations', 'agent_reward_spend_returns', 'agent_reward_system_receipts'],
  campaigns: ['invite_campaign_state', 'invite_campaign_configs', 'invite_campaign_orders', 'invite_campaign_relations', 'invite_campaign_codes', 'invite_campaign_claims', 'invite_campaign_ledger', 'invite_campaign_receipts', 'invite_campaign_facts', 'invite_campaign_batches', 'invite_campaign_bank_refs', 'invite_campaign_consumptions', 'invite_campaign_credit_authorizations', 'mall_campaign_core_schema', 'mall_campaign_paid_evidence', 'mall_campaign_credit_debits', 'mall_campaign_credit_returns', 'mall_campaign_purchase_anchors'],
  warehouse: ['warehouse_operations_schema', 'warehouse_operations_config', 'warehouse_inspection_tasks', 'warehouse_inspection_snapshots', 'warehouse_sea_quotes', 'warehouse_operation_photos', 'warehouse_operation_audit', 'warehouse_operation_receipts', 'warehouse_quote_notification_keys', 'warehouse_quote_line_outbox'],
  refunds: ['payment_refund_decisions', 'payment_refund_decision_units', 'payment_refund_admin_receipts', 'payment_refund_admin_audit', 'payment_refund_query_observations'],
  protection: ['transport_protection_draft_schema', 'transport_protection_draft_configs', 'transport_protection_draft_terms', 'transport_protection_draft_rates', 'transport_protection_draft_previews', 'transport_protection_draft_cases', 'transport_protection_draft_events', 'transport_protection_draft_receipts', 'transport_protection_candidate_state', 'transport_protection_operations_state', 'transport_protection_bank_evidence', 'transport_protection_allocation_freezes'],
});
const anchorNames = ['users', 'system_settings', 'packages', 'package_boxes', 'shipments', 'shipment_boxes', 'shipment_number_counters', 'shipment_status_events', 'notification_outbox', 'payments', 'invoices', 'bank_transfers', 'warehouses', 'mall_orders', 'mall_payments', 'mall_order_items', 'mall_products', 'mall_skus', 'payment_proof_events', 'operation_receipts'];
export function release07SourceAnchors() {
  const result = [];
  for (const value of Object.values(sourceSchema)) {
    if (!value || typeof value !== 'object') continue;
    let table: ReturnType<typeof getTableConfig>;
    try { table = getTableConfig(value as PgTable); } catch { continue; }
    if (!anchorNames.includes(table.name)) continue;
    result.push({ name: table.name,
      columns: table.columns.map(c => ({ name: c.name, type: c.getSQLType(), notNull: c.notNull })),
      indexNames: table.indexes.map(i => { if (!i.config.name) throw new Error('RELEASE_ANCHOR_INDEX_NAME_REQUIRED'); return i.config.name; }),
      constraintNames: [...table.checks.map(c => c.name), ...table.foreignKeys.map(f => f.getName())],
    });
  }
  if (result.length !== anchorNames.length) throw new Error('RELEASE_ANCHOR_SOURCE_INCOMPLETE');
  return result.sort((a,b) => a.name.localeCompare(b.name));
}
const normalizedType = (v: string) => v.toLowerCase().replace(/\s+/g,' ').replace(/,\s*/g,',').replace(/^serial$/, 'integer').replace(/^bigserial$/, 'bigint').replace(/^smallserial$/, 'smallint').replace(/^character varying/, 'varchar').replace(/^timestamp without time zone$/, 'timestamp');
export function release07Preflight(catalog: ReleaseCatalog, expected: { database: string; role: string }, options: { featureValues?: Record<string, unknown>; startupStillRunsDdl: boolean }) {
  const blockers: string[] = [], differences: string[] = [], warnings: string[] = [];
  if (catalog.formatVersion !== 1 || catalog.evidenceKind !== 'LIVE_CATALOG_METADATA' || catalog.customerRowsRead !== false || catalog.writes !== 0 || !Number.isFinite(Date.parse(catalog.observedAt))) blockers.push('CATALOG_EVIDENCE_NOT_LIVE_METADATA');
  if (catalog.target.database !== expected.database || catalog.target.role !== expected.role || catalog.target.schema !== 'public') blockers.push('CATALOG_TARGET_MISMATCH');
  if (!/^17\./.test(catalog.target.serverVersion)) blockers.push('CATALOG_PG17_REQUIRED');
  if (!Array.isArray(catalog.target.resolvedSearchPath) || !catalog.target.resolvedSearchPath.includes('public')) blockers.push('PUBLIC_NOT_IN_RESOLVED_SEARCH_PATH');
  const seen = new Set<string>();
  for (const r of catalog.relations) {
    const key = `${r.schema}.${r.name}`; if (seen.has(key)) blockers.push(`CATALOG_DUPLICATE:${key}`); seen.add(key);
    if (r.schema !== 'public' && anchorNames.includes(r.name)) blockers.push(`SEARCH_PATH_SHADOW:${key}`);
  }
  const publicSchema = catalog.schemas.find(s => s.nspname === 'public');
  if (!publicSchema?.effective_usage) blockers.push('PUBLIC_SCHEMA_USAGE_REQUIRED');
  if (publicSchema?.acl.some(a => a.grantee === 'PUBLIC' && a.privilege === 'CREATE')) blockers.push('PUBLIC_SCHEMA_UNTRUSTED_CREATE');
  if (publicSchema?.effective_create) warnings.push('RUNTIME_ROLE_CAN_CREATE_SCHEMA_OBJECTS_REQUIRES_PARENT_ROLE_REVIEW');
  const map = new Map(catalog.relations.filter(r => r.schema === 'public').map(r => [r.name,r]));
  for (const a of release07SourceAnchors()) {
    const r = map.get(a.name); if (!r) { differences.push(`MISSING_ANCHOR:${a.name}`); continue; }
    if (!['r','p'].includes(r.kind)) differences.push(`ANCHOR_NOT_TABLE:${a.name}`);
    for (const c of a.columns) {
      const actual = r.columns.find(v => v.name === c.name);
      if (!actual) differences.push(`MISSING_COLUMN:${a.name}.${c.name}`);
      else { if (normalizedType(actual.type) !== normalizedType(c.type)) differences.push(`COLUMN_TYPE:${a.name}.${c.name}:${actual.type}!=${c.type}`); if (actual.notNull !== c.notNull) differences.push(`COLUMN_NULLABILITY:${a.name}.${c.name}`); }
    }
    for (const name of a.indexNames) {
      const index = r.indexes.find(i => i.name === name);
      if (!index || !index.valid || !index.ready) differences.push(`INDEX_REVIEW:${a.name}.${name}`);
    }
    for (const name of a.constraintNames) { const c=r.constraints.find(v=>v.name===name); if (!c || !c.validated) differences.push(`CONSTRAINT_REVIEW:${a.name}.${name}`); }
    if (r.effectivePrivileges.SELECT !== true) blockers.push(`ANCHOR_SELECT_NOT_GRANTED:${a.name}`);
    if (r.rls || r.forceRls) warnings.push(`ANCHOR_RLS_EXACT_POLICY_REVIEW:${a.name}`);
    if (r.owner === catalog.target.role) warnings.push(`ANCHOR_RUNTIME_OWNER:${a.name}`);
  }
  const missingByFeature = Object.fromEntries(Object.entries(release07RequiredNewTables).map(([name,tables]) => [name,tables.filter(t => !map.has(t))]));
  if (missingByFeature.originalFirstDeparture.length) blockers.push('ORIGINAL_FIRST_DEPARTURE_REQUIRES_UNAPPLIED_PICKING_SCHEMA');
  if (options.startupStillRunsDdl) blockers.push('STARTUP_STILL_EXECUTES_LEGACY_V381_V384_DDL');
  if (!options.featureValues) blockers.push('FORMAL_FEATURE_VALUES_NOT_OBSERVED');
  else for (const key of release07FeatureFlags) {
    const v = options.featureValues[key];
    if (v !== undefined && v !== false && v !== 0) blockers.push(`NEW_FEATURE_NOT_CONFIRMED_OFF:${key}`);
  }
  if (differences.length) blockers.push('ANCHOR_EXACT_DIFF_REQUIRES_APPROVAL');
  return { status: blockers.length ? 'BLOCKED' : 'OFFLINE_COMPATIBILITY_METADATA_PASS', blockers, differences, warnings, missingByFeature,
    runtimeVerified: false, deploymentAuthorized: false, migrationsApplied: false, writes: 0,
    note: 'Metadata comparison never proves grant policy adequacy, real providers, native runtime, marker/config rows or deployment readiness.' };
}
