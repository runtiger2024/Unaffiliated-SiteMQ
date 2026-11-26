import { createHash, randomBytes } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import { v2 as cloudinary } from 'cloudinary';
import type { PrivateObjectAdapter } from './privateVerificationObjects';

export interface PrivateCloudinaryCredentials { cloudName: string; apiKey: string; apiSecret: string; }
export interface PrivateCloudinaryConfig {
  /** Explicitly confirmed SAME existing account; not an environment approval boolean. */
  expectedCloudName?: string;
  credentials?: Partial<PrivateCloudinaryCredentials>;
}
export interface PrivateCloudinaryPolicyProof {
  cloudName: string;
  credentialSha256: string;
  evidenceSha256: string;
  verifiedAt: string;
  expiresAt: string;
  checks: {
    authenticatedRawPut: true;
    backendDownloadHash: true;
    anonymousOriginalDenied: true;
    anonymousDerivedDenied: true;
    fixedSyntheticDeleteAbsent: true;
    backupDisabledForSyntheticUpload: true;
  };
}
export interface PrivateCloudinaryOperationOptions {
  cloud_name: string; api_key: string; api_secret: string;
  resource_type: 'raw'; type: 'authenticated'; upload_prefix: 'https://api.cloudinary.com';
  timeout: number; secure: true; signature_algorithm: 'sha256';
  /** SDK's global OAuth/proxy fallback is rejected by the default boundary, never mutated. */
  oauth_token: string;
  api_proxy: string;
}
export interface PrivateCloudinarySdk {
  upload(source: string, options: PrivateCloudinaryOperationOptions & {
    public_id: string; overwrite: false; backup: false; context: Record<string, string>;
    use_filename: false; unique_filename: false; discard_original_filename: true;
    return_delete_token: false; async: false; headers: string;
  }): Promise<unknown>;
  resource(key: string, options: PrivateCloudinaryOperationOptions): Promise<unknown>;
  destroy(key: string, options: PrivateCloudinaryOperationOptions & { invalidate: true; backup: false }): Promise<unknown>;
  privateDownloadUrl(key: string, format: string, options: PrivateCloudinaryOperationOptions & { timestamp: number; expires_at: number; attachment: true }): string;
}
export interface PrivateCloudinaryDependencies {
  getCredentials?: () => Promise<PrivateCloudinaryCredentials>;
  /** Trusted server-only proof reader. MUST NOT be constructed from client input or configuration=true.
   * No implicit synthetic writes: parent supplies exact same-account, finite synthetic verification. */
  verifyPolicy?: (binding: { cloudName: string; credentialSha256: string }) => Promise<PrivateCloudinaryPolicyProof | null>;
  sdk?: PrivateCloudinarySdk;
  request?: typeof fetch;
  clock?: () => Date;
  timeoutMs?: number;
}
const MAX_BYTES = 8 * 1024 * 1024;
const PROOF_MAX_MS = 5 * 60 * 1000;
const DOWNLOAD_SECONDS = 30;
const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const unknown = (): never => { throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '私密儲存結果未知，請查詢原操作，不可重新上傳或擴大刪除' }); };
const invalid = (): never => { throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '私密儲存位置或資訊不合法' }); };
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return unknown();
  return value as Record<string, unknown>;
};
export function validatePrivateCloudinaryKey(key: string): void {
  // Cloudinary public IDs have a 255-character limit. Never normalize, strip an extension or prepend staging.
  if (typeof key !== 'string' || key.length > 255 || !/^private-verification\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(key)) invalid();
}
function metadataDigest(metadata: Record<string, string>): string {
  const entries = Object.entries(metadata).sort(([a], [b]) => a.localeCompare(b));
  const allowed = new Set(['owner', 'application', 'document', 'slot', 'sha256', 'purpose', 'key-version', 'package-id', 'warehouse-id']);
  if (!entries.length || entries.length > 9 || entries.some(([k, v]) => !allowed.has(k) || typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(v)) || !/^[a-f0-9]{64}$/.test(metadata.sha256 ?? '')) invalid();
  // Original caller metadata (including opaque IDs) never goes to the provider; only its canonical digest.
  return digest(JSON.stringify(entries));
}
function validCredentials(c: Partial<PrivateCloudinaryCredentials> | undefined, expected: string | undefined): c is PrivateCloudinaryCredentials {
  return !!c && !!expected && /^[a-z0-9][a-z0-9_-]{0,62}$/.test(expected) && c.cloudName === expected && /^[0-9]{3,64}$/.test(c.apiKey ?? '') && /^[A-Za-z0-9_-]{3,256}$/.test(c.apiSecret ?? '');
}
function credentialDigest(c: PrivateCloudinaryCredentials): string { return digest(JSON.stringify([c.cloudName, c.apiKey, c.apiSecret])); }

/** Pure existing ENV mapping; never reads process.env or .env and adds no new environment variables. */
export function privateCloudinaryConfigFromEnvironment(env: Record<string, string | undefined>, expectedCloudName?: string): PrivateCloudinaryConfig {
  return { expectedCloudName, credentials: { cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY, apiSecret: env.CLOUDINARY_API_SECRET } };
}
/** Same DB-setting > existing ENV priority as storage.ts, without importing its global config/env module. */
export function createPrivateCloudinaryCredentialGetter(
  env: Record<string, string | undefined>,
  getSettingByKey: (key: string) => Promise<{ value: string | null } | null | undefined>,
): () => Promise<PrivateCloudinaryCredentials> {
  const fallback = Object.freeze({ cloudName: env.CLOUDINARY_CLOUD_NAME ?? '', apiKey: env.CLOUDINARY_API_KEY ?? '', apiSecret: env.CLOUDINARY_API_SECRET ?? '' });
  return async () => {
    try {
      const [cloud, key, secret] = await Promise.all(['cloudinary_cloud_name', 'cloudinary_api_key', 'cloudinary_api_secret'].map(getSettingByKey));
      return { cloudName: cloud?.value || fallback.cloudName, apiKey: key?.value || fallback.apiKey, apiSecret: secret?.value || fallback.apiSecret };
    } catch { return { ...fallback }; }
  };
}

/** Installed v2 SDK boundary: credentials are explicit on EVERY call; never cloudinary.config(). */
function assertSdkIsolation(): void {
  // SDK 2.9.0 uses options.oauth_token || config().oauth_token and similarly for api_proxy.
  // Empty options cannot override a truthy global value: refuse it rather than use/change that authority.
  const globals = cloudinary.config();
  if (globals.oauth_token || globals.api_proxy) unknown();
}
const defaultSdk: PrivateCloudinarySdk = {
  upload: (source, options) => { assertSdkIsolation(); return cloudinary.uploader.upload(source, options); },
  resource: (key, options) => { assertSdkIsolation(); return cloudinary.api.resource(key, options); },
  destroy: (key, options) => { assertSdkIsolation(); return cloudinary.uploader.destroy(key, options); },
  privateDownloadUrl: (key, format, options) => { assertSdkIsolation(); return cloudinary.utils.private_download_url(key, format, options); },
};

export function createPrivateCloudinaryAdapter(input: PrivateCloudinaryConfig, deps: PrivateCloudinaryDependencies = {}): PrivateObjectAdapter {
  const config = Object.freeze({ ...input, credentials: input.credentials && Object.freeze({ ...input.credentials }) });
  const sdk = deps.sdk ?? defaultSdk, request = deps.request ?? globalThis.fetch, clock = deps.clock ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? 15000;
  let proof: PrivateCloudinaryPolicyProof | null = null, currentCredentialDigest = '', credentialsInvalid = false;
  const configurationReadiness = (): string[] => [
    ...(!config.expectedCloudName || !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(config.expectedCloudName) ? ['PRIVATE_CLOUDINARY_SAME_ACCOUNT_NOT_CONFIRMED'] : []),
    ...(!deps.getCredentials && !validCredentials(config.credentials, config.expectedCloudName) || credentialsInvalid ? ['PRIVATE_CLOUDINARY_CREDENTIALS_NOT_CONFIGURED'] : []),
    ...(!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000 ? ['PRIVATE_CLOUDINARY_TIMEOUT_INVALID'] : []),
  ];
  const proofValid = (p: PrivateCloudinaryPolicyProof | null): boolean => {
    if (!p) return false;
    const now = clock().getTime(), start = Date.parse(p.verifiedAt), end = Date.parse(p.expiresAt);
    const checks = p.checks;
    return Number.isFinite(now) && Number.isFinite(start) && Number.isFinite(end) && start <= now && now < end && end - start <= PROOF_MAX_MS && end > start &&
      p.cloudName === config.expectedCloudName && p.credentialSha256 === currentCredentialDigest && /^[a-f0-9]{64}$/.test(p.evidenceSha256) &&
      !!checks && checks.authenticatedRawPut === true && checks.backendDownloadHash === true && checks.anonymousOriginalDenied === true && checks.anonymousDerivedDenied === true && checks.fixedSyntheticDeleteAbsent === true && checks.backupDisabledForSyntheticUpload === true;
  };
  const readiness = (): string[] => [...configurationReadiness(), ...(!proofValid(proof) ? ['PRIVATE_CLOUDINARY_POLICY_NOT_VERIFIED'] : [])];
  const operationProofValid = (c: PrivateCloudinaryCredentials): boolean => credentialDigest(c) === currentCredentialDigest && proofValid(proof);
  async function bounded<T>(work: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([Promise.resolve().then(work), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('bounded')), timeoutMs); })]);
    } catch { return unknown(); }
    finally { if (timer) clearTimeout(timer); }
  }
  async function credentials(): Promise<PrivateCloudinaryCredentials> {
    // A getter permits deferred DB configuration, but every operation still validates exact account/credentials.
    if (configurationReadiness().some(v => v !== 'PRIVATE_CLOUDINARY_CREDENTIALS_NOT_CONFIGURED')) unknown();
    let c: Partial<PrivateCloudinaryCredentials> | undefined;
    try { c = deps.getCredentials ? await bounded(deps.getCredentials) : config.credentials; } catch { credentialsInvalid = true; proof = null; return unknown(); }
    if (!validCredentials(c, config.expectedCloudName)) { credentialsInvalid = true; proof = null; return unknown(); }
    credentialsInvalid = false;
    const binding = credentialDigest(c);
    if (binding !== currentCredentialDigest) { currentCredentialDigest = binding; proof = null; }
    return Object.freeze({ ...c });
  }
  function options(c: PrivateCloudinaryCredentials): PrivateCloudinaryOperationOptions {
    return { cloud_name: c.cloudName, api_key: c.apiKey, api_secret: c.apiSecret, resource_type: 'raw', type: 'authenticated', upload_prefix: 'https://api.cloudinary.com', timeout: timeoutMs, secure: true, signature_algorithm: 'sha256', oauth_token: '', api_proxy: '' };
  }
  async function approved(): Promise<PrivateCloudinaryCredentials> {
    const c = await credentials();
    if (credentialDigest(c) !== currentCredentialDigest) unknown();
    if (!proofValid(proof)) {
      proof = null;
      if (!deps.verifyPolicy) unknown();
      let candidate: PrivateCloudinaryPolicyProof | null;
      try { candidate = await bounded(() => deps.verifyPolicy!({ cloudName: c.cloudName, credentialSha256: currentCredentialDigest })); } catch { return unknown(); }
      if (!proofValid(candidate) || credentialDigest(c) !== currentCredentialDigest) unknown();
      // Copy the trusted receipt so an external object cannot mutate cached authority.
      proof = { ...candidate!, checks: { ...candidate!.checks } };
    }
    return c;
  }
  function verifyResource(value: unknown, key: string, expectedMetadataDigest?: string) {
    const r = record(value), ctx = record(record(r.context).custom);
    const keys = ['pv_schema', 'pv_metadata_sha256', 'pv_payload_sha256', 'pv_payload_bytes', 'pv_write_nonce'];
    if (r.public_id !== key || r.resource_type !== 'raw' || r.type !== 'authenticated' || typeof r.asset_id !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(r.asset_id) || !Number.isSafeInteger(r.version) || Number(r.version) < 1 || !Number.isSafeInteger(r.bytes) || Number(r.bytes) < 1 || Number(r.bytes) > MAX_BYTES || Object.keys(ctx).length !== keys.length || keys.some(k => typeof ctx[k] !== 'string') || ctx.pv_schema !== 'v1' || !/^[a-f0-9]{64}$/.test(String(ctx.pv_metadata_sha256)) || !/^[a-f0-9]{64}$/.test(String(ctx.pv_payload_sha256)) || !/^[a-f0-9]{32}$/.test(String(ctx.pv_write_nonce)) || ctx.pv_payload_bytes !== String(r.bytes) || expectedMetadataDigest !== undefined && ctx.pv_metadata_sha256 !== expectedMetadataDigest || r.backup === true || Array.isArray(r.access_control) && r.access_control.length > 0) unknown();
    return { assetId: String(r.asset_id), version: Number(r.version), bytes: Number(r.bytes), context: Object.fromEntries(keys.map(k => [k, String(ctx[k])])) };
  }
  async function resource(key: string, c: PrivateCloudinaryCredentials): Promise<unknown | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Only the installed Admin SDK's structured exact HTTP 404 means absent; transport/name/message never do.
      return await Promise.race([Promise.resolve().then(() => sdk.resource(key, options(c))), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('bounded')), timeoutMs); })]);
    } catch (error) {
      const e = error as { error?: { http_code?: unknown }; http_code?: unknown } | null;
      if (e && typeof e === 'object' && (e.error?.http_code === 404 || e.http_code === 404)) return null;
      return unknown();
    } finally { if (timer) clearTimeout(timer); }
  }
  async function download(key: string, c: PrivateCloudinaryCredentials, r: ReturnType<typeof verifyResource>): Promise<Buffer> {
    if (!operationProofValid(c)) unknown();
    const seconds = Math.floor(clock().getTime() / 1000);
    if (!Number.isSafeInteger(seconds)) unknown();
    let url: URL;
    try { url = new URL(sdk.privateDownloadUrl(key, '', { ...options(c), timestamp: seconds, expires_at: seconds + DOWNLOAD_SECONDS, attachment: true })); } catch { return unknown(); }
    const q = url.searchParams, allowed = new Set(['timestamp', 'public_id', 'format', 'type', 'attachment', 'expires_at', 'signature', 'api_key']);
    if (url.protocol !== 'https:' || url.hostname !== 'api.cloudinary.com' || url.port || url.username || url.password || url.hash || url.pathname !== `/v1_1/${c.cloudName}/raw/download` || Array.from(q.keys()).some(k => !allowed.has(k) || q.getAll(k).length !== 1) || q.get('public_id') !== key || q.get('type') !== 'authenticated' || q.get('api_key') !== c.apiKey || q.get('timestamp') !== String(seconds) || q.get('expires_at') !== String(seconds + DOWNLOAD_SECONDS) || !/^[a-f0-9]{64}$/.test(q.get('signature') ?? '') || q.has('format') && q.get('format') !== '' || q.get('attachment') !== 'true') unknown();
    const signal = AbortSignal.timeout(timeoutMs);
    return bounded(async () => {
      // URL is confined to this backend call. Never return/log it or forward a provider exception/cause.
      const response = await request(url, { method: 'GET', redirect: 'error', signal, headers: { 'cache-control': 'no-store', 'accept-encoding': 'identity' } });
      if (!response.ok || response.redirected || response.status !== 200 || response.url && response.url !== url.href || response.headers.get('content-encoding') && response.headers.get('content-encoding') !== 'identity') unknown();
      const length = response.headers.get('content-length');
      if (!length || !/^[1-9][0-9]*$/.test(length) || Number(length) !== r.bytes || Number(length) > MAX_BYTES) unknown();
      const reader = response.body?.getReader(); if (!reader) unknown();
      const chunks: Uint8Array[] = []; let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader!.read(); if (done) break;
          size += value.byteLength; if (size > r.bytes || size > MAX_BYTES || signal.aborted) unknown(); chunks.push(value);
        }
        const body = Buffer.concat(chunks);
        if (size !== r.bytes || digest(body) !== r.context.pv_payload_sha256 || Math.floor(clock().getTime() / 1000) >= seconds + DOWNLOAD_SECONDS) unknown();
        return body;
      } catch { try { await reader!.cancel(); } catch {} return unknown(); }
      finally { reader!.releaseLock(); }
    });
  }
  async function inspectExact(key: string, metadata: Record<string, string>, c: PrivateCloudinaryCredentials): Promise<{ state: 'PRESENT' | 'ABSENT' }> {
    const expected = metadataDigest(metadata), value = await resource(key, c);
    if (!operationProofValid(c)) unknown();
    if (value === null) return { state: 'ABSENT' };
    const before = verifyResource(value, key, expected);
    await download(key, c, before);
    const after = verifyResource(await resource(key, c), key, expected);
    if (JSON.stringify(before) !== JSON.stringify(after) || !operationProofValid(c)) unknown();
    return { state: 'PRESENT' };
  }
  return {
    providerName: 'CLOUDINARY_AUTHENTICATED_RAW', readiness, configurationReadiness,
    async assertPrivate() { await approved(); },
    async put(key, payload, metadata) {
      validatePrivateCloudinaryKey(key); const expected = metadataDigest(metadata);
      if (!(payload instanceof Uint8Array) || !payload.byteLength || payload.byteLength > MAX_BYTES) invalid();
      const bytes = Buffer.from(payload), c = await approved();
      // Warehouse caller supplies raw photo bytes; identity caller supplies already encrypted JSON whose
      // plaintext digest is deliberately NOT compared to cipher bytes. Crypto stays outside this adapter.
      if (key.startsWith('private-verification/warehouse/') && digest(bytes) !== metadata.sha256) invalid();
      // Do not claim an existing object is a fresh write, even if all old content matches.
      if (await resource(key, c) !== null) unknown();
      if (!operationProofValid(c)) unknown();
      const context = { pv_schema: 'v1', pv_metadata_sha256: expected, pv_payload_sha256: digest(bytes), pv_payload_bytes: String(bytes.length), pv_write_nonce: randomBytes(16).toString('hex') };
      const result = await bounded(() => sdk.upload(`data:application/octet-stream;base64,${bytes.toString('base64')}`, { ...options(c), public_id: key, overwrite: false, backup: false, context, use_filename: false, unique_filename: false, discard_original_filename: true, return_delete_token: false, async: false, headers: 'X-Robots-Tag: noindex' }));
      if (record(result).existing === true) unknown();
      const written = verifyResource(result, key, expected);
      if (written.bytes !== bytes.length || Object.entries(context).some(([k, v]) => written.context[k] !== v)) unknown();
      const observed = verifyResource(await resource(key, c), key, expected);
      if (JSON.stringify(written) !== JSON.stringify(observed)) unknown();
      if (!(await download(key, c, observed)).equals(bytes)) unknown();
      if (JSON.stringify(observed) !== JSON.stringify(verifyResource(await resource(key, c), key, expected)) || !operationProofValid(c)) unknown();
    },
    async get(key, metadata) {
      validatePrivateCloudinaryKey(key); const expected = metadataDigest(metadata), c = await approved();
      const before = verifyResource(await resource(key, c), key, expected), bytes = await download(key, c, before);
      const after = verifyResource(await resource(key, c), key, expected);
      if (JSON.stringify(before) !== JSON.stringify(after) || !operationProofValid(c)) unknown();
      return bytes;
    },
    async delete(key) {
      validatePrivateCloudinaryKey(key); const c = await approved(), value = await resource(key, c);
      if (!operationProofValid(c)) unknown();
      if (value === null) return;
      verifyResource(value, key);
      // Installed destroy SDK ignores backup: false (only uploads support it). NO historical backup purge claim.
      const result = record(await bounded(() => sdk.destroy(key, { ...options(c), invalidate: true, backup: false })));
      if (result.result !== 'ok' || await resource(key, c) !== null || !operationProofValid(c)) unknown();
    },
    async inspect(key, metadata) {
      try { validatePrivateCloudinaryKey(key); metadataDigest(metadata); return await inspectExact(key, metadata, await approved()); }
      catch { return { state: 'UNKNOWN' }; }
    },
  };
}
