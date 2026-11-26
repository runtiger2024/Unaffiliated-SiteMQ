import { z } from 'zod';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { readPrivacyKeyringEnvironment } from './privateVerificationKeyring';
import { STAR_BOSS_PRIVATE_ENV_ALLOWLIST, starBossPrivateDeploymentReceiptSchema, loadStarBossPrivateBootstrap } from './privateStarBossBootstrap';
import { createPrivateCloudinaryCredentialGetter } from './privateCloudinaryAdapter';
import { createPrivateCloudinaryReadonlyEvidenceReader } from './privateCloudinaryReadonlyVerifier';
import { createPrivateCloudinaryReadonlyTransport } from './privateCloudinaryReadonlyTransport';
import type { ApprovedCompleteStageBootstrap } from './completeStageBootstrap';

/** This is a signed server-side Render setting, not a client/ENV approval boolean.
 * No key values, provider URLs, document bytes or signatures are returned to public APIs. */
export const STAR_BOSS_RUNTIME_MANIFEST_ENV = 'PRIVATE_STAR_BOSS_RUNTIME_MANIFEST_JSON';
export const STAR_BOSS_RUNTIME_AUTHORITY = Object.freeze({
  serviceId: 'srv-d4a276qdbo4c73c3fa90', repo: 'runtiger2024/runpiggycom', branch: 'main', cloudName: 'dtp2zofus',
  ddlSha256: '0c83dbd3bc021508da05b630d4f3bdf4ec86325a4fe1a10ba182fa164c6b0652',
});
const reference = z.string().regex(/^[A-Za-z0-9_-]{8,160}$/).refine(v => !/(?:synthetic|fake|test|candidate)/i.test(v));
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const publicId = z.string().regex(/^private-verification\/verifier\/[A-Za-z0-9_-]{8,128}$/);
export const starBossReadonlySetupSchema = z.object({
  source: z.literal('FORMAL_SERVER_OWNED_VERIFICATION'), approvalReference: reference,
  cloudName: z.literal(STAR_BOSS_RUNTIME_AUTHORITY.cloudName), credentialSha256: hash, setupVerifiedAt: z.string().datetime(),
  anchor: z.object({ publicId, assetId: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/), version: z.number().int().positive(), payloadSha256: hash,
    byteLength: z.number().int().min(1).max(8192), noPii: z.literal(true), backupDisabledAtPut: z.literal(true), authenticatedRawPut: z.literal(true) }).strict(),
  deletedProbe: z.object({ publicId, deletedAt: z.string().datetime(), fixedSyntheticDeleteAbsent: z.literal(true) }).strict(),
  anonymousOriginalUrl: z.string().url(), anonymousDerivedUrl: z.string().url(),
}).strict();
const unsignedManifestSchema = z.object({
  source: z.literal('FORMAL_SERVER_OWNED_STAR_BOSS_RUNTIME'), serviceId: z.literal(STAR_BOSS_RUNTIME_AUTHORITY.serviceId),
  repo: z.literal(STAR_BOSS_RUNTIME_AUTHORITY.repo), branch: z.literal(STAR_BOSS_RUNTIME_AUTHORITY.branch),
  releaseGitCommit: z.string().regex(/^[a-f0-9]{40}$/), releaseSourceSha256: hash,
  ddlSha256: z.literal(STAR_BOSS_RUNTIME_AUTHORITY.ddlSha256),
  receipt: starBossPrivateDeploymentReceiptSchema, setup: starBossReadonlySetupSchema,
}).strict();
export const starBossRuntimeManifestSchema = unsignedManifestSchema.extend({ signature: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}_[a-f0-9]{64}$/) }).strict();
export type StarBossRuntimeManifest = z.infer<typeof starBossRuntimeManifestSchema>;
type UnsignedManifest = z.infer<typeof unsignedManifestSchema>;
/** Exact JSON canonicalization; do not use identity normalization to sign configuration. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const r = value as Record<string, unknown>;
  return '{' + Object.keys(r).sort().map(k => JSON.stringify(k) + ':' + canonical(r[k])).join(',') + '}';
}
function allowedEnvironment(raw: Record<string, string | undefined>) {
  const result: Record<string, string | undefined> = {};
  for (const key of STAR_BOSS_PRIVATE_ENV_ALLOWLIST) if (raw[key] !== undefined) result[key] = raw[key];
  return Object.freeze(result);
}
const MANIFEST_MAC_DOMAIN = 'SERVER_DEPLOYMENT_MANIFEST_STAR_BOSS_V1';
/** Operator-only pure sealing primitive. Runtime never signs or writes a manifest.
 * The original HMAC keyring's exact bank-token primitive supplies retained-key MAC verification;
 * a dedicated non-bank domain prevents collisions with real bank account tokens. */
export function sealStarBossRuntimeManifest(raw: unknown, environment: Record<string, string | undefined>): StarBossRuntimeManifest {
  const payload = unsignedManifestSchema.parse(raw);
  const crypto = readPrivacyKeyringEnvironment(allowedEnvironment(environment));
  if (crypto.readiness().length) throw new Error('PRIVATE_RUNTIME_CRYPTO_NOT_CONFIGURED');
  return { ...payload, signature: crypto.bankToken(MANIFEST_MAC_DOMAIN, canonical(payload)) };
}
export function verifyStarBossRuntimeManifest(raw: unknown, environment: Record<string, string | undefined>, clock = () => new Date()): StarBossRuntimeManifest | null {
  try {
    if (typeof raw === 'string') { if (Buffer.byteLength(raw) > 65536) return null; raw = JSON.parse(raw); }
    const manifest = starBossRuntimeManifestSchema.parse(raw), { signature, ...payload } = manifest;
    if (environment.NODE_ENV !== 'production' || environment.RENDER !== 'true' || environment.RENDER_SERVICE_ID !== manifest.serviceId ||
      environment.RENDER_GIT_REPO_SLUG !== manifest.repo || environment.RENDER_GIT_BRANCH !== manifest.branch || environment.RENDER_GIT_COMMIT !== manifest.releaseGitCommit) return null;
    const r = manifest.receipt, s = manifest.setup, now = clock().getTime();
    if (!Number.isFinite(now) || r.sourceSha256 !== manifest.releaseSourceSha256 || r.cloudName !== s.cloudName || r.approvalReference !== s.approvalReference ||
      Date.parse(r.approvedAt) > now || Date.parse(s.setupVerifiedAt) > now || Date.parse(s.deletedProbe.deletedAt) > now ||
      Date.parse(s.deletedProbe.deletedAt) < Date.parse(s.setupVerifiedAt) || s.anchor.publicId === s.deletedProbe.publicId) return null;
    const crypto = readPrivacyKeyringEnvironment(allowedEnvironment(environment));
    if (crypto.readiness().length || crypto.keyVersion !== r.cryptoKeyVersion || crypto.fingerprintVersion !== r.cryptoFingerprintVersion ||
      !signature.startsWith(r.cryptoFingerprintVersion + '_') || !crypto.matchesBankToken(signature, MANIFEST_MAC_DOMAIN, canonical(payload))) return null;
    return manifest;
  } catch { return null; }
}
const requiredTables = Object.freeze([
  'agent_subscription_schema','agent_subscription_purchases','agent_subscription_events','agent_subscription_periods','agent_subscription_receipts',
  'agent_rewards_schema','agent_reward_sources','agent_reward_ledger','agent_reward_cases','agent_reward_bank_references','agent_reward_batches',
  'agent_reward_preferences','agent_reward_receipts','agent_reward_trusted_events','agent_reward_invitation_links','agent_reward_shipping_authorizations',
  'agent_reward_consumptions','agent_reward_spend_allocations','agent_reward_spend_returns','private_verification_schema','private_verification_entities',
  'private_verification_audit','private_verification_cleanup_control','private_verification_cleanup_runs','private_identity_manual_registry',
  'agent_reward_system_receipts','agent_reward_referral_bindings','private_annual_identity_facts','private_annual_identity_bindings',
]);
/** Read-only metadata and three existing markers; never CREATE/ALTER/SET/GRANT or infer approval. */
export async function assertStarBossRuntimeCatalog(database: Pick<NodePgDatabase<any>, 'execute'>): Promise<void> {
  const rows = (await database.execute(sql`SELECT c.relname AS name,c.relkind AS kind FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY(ARRAY[${sql.join(requiredTables.map(n => sql`${n}`),sql`, `)}]::text[])`)).rows;
  if (rows.length !== requiredTables.length || requiredTables.some(name => !rows.some(r => r.name === name && ['r','p'].includes(String(r.kind))))) throw new Error('PRIVATE_RUNTIME_REQUIRED_CATALOG_MISSING');
  const markers = (await database.execute(sql`SELECT (SELECT version FROM public.agent_subscription_schema WHERE id=1) AS subscription_version,(SELECT version FROM public.agent_rewards_schema WHERE id=1) AS reward_version,(SELECT version FROM public.private_verification_schema WHERE id=1) AS privacy_version`)).rows;
  if (markers.length !== 1 || markers[0].subscription_version !== 1 || markers[0].reward_version !== 1 || markers[0].privacy_version !== 1) throw new Error('PRIVATE_RUNTIME_SCHEMA_MARKER_MISMATCH');
}
interface RuntimeDependencies {
  getDatabase?: () => Promise<Pick<NodePgDatabase<any>, 'execute'> | null>;
  getSettingByKey?: (key: string) => Promise<{ value: string | null } | null | undefined>;
  request?: typeof fetch; clock?: () => Date;
}
export async function loadStarBossRuntimeFromRender(environment: Record<string, string | undefined>, dependencies: RuntimeDependencies = {}): Promise<
  { state: 'CONFIGURED_CANDIDATE'; bootstrap: ApprovedCompleteStageBootstrap; blockers: string[] } |
  { state: 'UNAVAILABLE'; bootstrap: null; blockers: string[] }> {
  const unavailable = (reason: string) => ({ state: 'UNAVAILABLE' as const, bootstrap: null, blockers: [reason] });
  const clock = dependencies.clock ?? (() => new Date());
  const raw = environment[STAR_BOSS_RUNTIME_MANIFEST_ENV];
  if (!raw) return unavailable('PRIVATE_SERVER_DEPLOYMENT_MANIFEST_MISSING');
  const manifest = verifyStarBossRuntimeManifest(raw, environment, clock);
  if (!manifest) return unavailable('PRIVATE_SERVER_DEPLOYMENT_MANIFEST_UNTRUSTED');
  try {
    const getDatabase = dependencies.getDatabase ?? (async () => { const { getDb } = await import('../db'); return getDb(); });
    const database = await getDatabase(); if (!database) return unavailable('PRIVATE_RUNTIME_DATABASE_UNAVAILABLE');
    await assertStarBossRuntimeCatalog(database);
    const readSetting = dependencies.getSettingByKey ?? (async (key: string) => { const { getSettingByKey } = await import('../db'); const row = await getSettingByKey(key); return row ? { value: row.value } : null; });
    const credentials = createPrivateCloudinaryCredentialGetter(allowedEnvironment(environment), readSetting);
    const transport = createPrivateCloudinaryReadonlyTransport(manifest.setup, { getCredentials: credentials, request: dependencies.request, clock });
    const observations = createPrivateCloudinaryReadonlyEvidenceReader(manifest.setup, transport, clock);
    const stillAuthorized = () => {
      const current = verifyStarBossRuntimeManifest(environment[STAR_BOSS_RUNTIME_MANIFEST_ENV], environment, clock);
      return current !== null && canonical(current) === canonical(manifest);
    };
    const cloudinaryEvidenceReader = { async read(binding: { cloudName: string; credentialSha256: string }) {
      if (!stillAuthorized()) return null;
      const result = await observations.read(binding);
      return stillAuthorized() ? result : null;
    } };
    const loaded = await loadStarBossPrivateBootstrap({ approvalReference: manifest.receipt.approvalReference, expectedSourceSha256: manifest.releaseSourceSha256,
      expectedCloudName: manifest.receipt.cloudName, environment: allowedEnvironment(environment) }, {
      receipts: { async read(reference) { return stillAuthorized() && reference === manifest.receipt.approvalReference ? manifest.receipt : null; } },
      cloudinaryEvidenceReader, clock,
    });
    if (loaded.state !== 'CONFIGURED_CANDIDATE') return loaded;
    return { ...loaded, blockers: ['PRIVATE_PROVIDER_LIVE_VERIFICATION_REQUIRED'] };
  } catch { return unavailable('PRIVATE_RUNTIME_CATALOG_OR_CONFIGURATION_UNAVAILABLE'); }
}
