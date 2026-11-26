import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { v2 as cloudinary } from 'cloudinary';
import { createPrivateCloudinaryAdapter, createPrivateCloudinaryCredentialGetter, privateCloudinaryConfigFromEnvironment, validatePrivateCloudinaryKey, type PrivateCloudinaryCredentials, type PrivateCloudinaryPolicyProof, type PrivateCloudinarySdk } from './privateCloudinaryAdapter';

// All provider/network/policy behavior below is SYNTHETIC. NO live credentials, DB, .env or user attachment.
const hash = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');
const key = 'private-verification/7/application_opaque/document_opaque';
const metadata = { owner: '7', application: 'application_opaque', document: 'document_opaque', slot: 'ID_FRONT', sha256: 'a'.repeat(64), purpose: 'IDENTITY', 'key-version': 'synthetic_v1' };
const credentials: PrivateCloudinaryCredentials = { cloudName: 'synthetic_cloud', apiKey: '123456789', apiSecret: 'SYNTHETIC_SECRET_NOT_REAL' };
const now = new Date('2026-11-26T02:00:00.000Z');
function receipt(binding: { cloudName: string; credentialSha256: string }): PrivateCloudinaryPolicyProof {
  return { ...binding, evidenceSha256: hash('FAKE_POLICY_RECEIPT_NOT_LIVE'), verifiedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 60000).toISOString(), checks: { authenticatedRawPut: true, backendDownloadHash: true, anonymousOriginalDenied: true, anonymousDerivedDenied: true, fixedSyntheticDeleteAbsent: true, backupDisabledForSyntheticUpload: true } };
}
type Asset = { public_id: string; resource_type: string; type: string; asset_id: string; version: number; bytes: number; context: { custom: Record<string, string> }; secure_url?: string; backup?: boolean; access_control?: unknown[]; existing?: boolean };
function harness(extra: { timeoutMs?: number; sdk?: PrivateCloudinarySdk } = {}) {
  let time = now;
  const assets = new Map<string, { body: Buffer; value: Asset }>();
  const resource = vi.fn<PrivateCloudinarySdk['resource']>(async k => {
    const item = assets.get(k); if (!item) throw { error: { http_code: 404, message: 'synthetic exact missing' } };
    return structuredClone(item.value);
  });
  const upload = vi.fn<PrivateCloudinarySdk['upload']>(async (source, options) => {
    const old = assets.get(options.public_id);
    if (old) return { ...structuredClone(old.value), existing: true };
    const body = Buffer.from(source.split(',')[1], 'base64');
    const value: Asset = { public_id: options.public_id, resource_type: 'raw', type: 'authenticated', asset_id: 'synthetic_asset_0001', version: 1, bytes: body.length, context: { custom: { ...options.context } }, secure_url: 'https://res.cloudinary.com/DO_NOT_EXPOSE_SIGNED_CDN' };
    assets.set(options.public_id, { body, value }); return structuredClone(value);
  });
  const destroy = vi.fn<PrivateCloudinarySdk['destroy']>(async k => { assets.delete(k); return { result: 'ok' }; });
  // Uses the REAL installed SDK URL/signature helper with explicit synthetic credentials; no request.
  const privateDownloadUrl = vi.fn<PrivateCloudinarySdk['privateDownloadUrl']>((k, format, options) => cloudinary.utils.private_download_url(k, format, options));
  const sdk: PrivateCloudinarySdk = extra.sdk ?? { upload, resource, destroy, privateDownloadUrl };
  const request = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input)), asset = assets.get(url.searchParams.get('public_id')!);
    expect(url.origin).toBe('https://api.cloudinary.com'); expect(init?.redirect).toBe('error');
    if (!asset) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(asset.body), { headers: { 'content-length': String(asset.body.length) } });
  });
  const verifyPolicy = vi.fn(async (binding: { cloudName: string; credentialSha256: string }) => receipt(binding));
  const adapter = createPrivateCloudinaryAdapter({ expectedCloudName: credentials.cloudName, credentials }, { sdk, request, verifyPolicy, clock: () => time, timeoutMs: extra.timeoutMs });
  return { adapter, assets, resource, upload, destroy, privateDownloadUrl, request, verifyPolicy, setTime: (t: Date) => { time = t; } };
}
const cipher = Buffer.from(JSON.stringify({ version: 1, keyVersion: 'synthetic_v1', iv: 'SYNTHETIC', ciphertext: 'ENCRYPTED', tag: 'SYNTHETIC' }));
afterEach(() => vi.restoreAllMocks());

describe('Cloudinary authenticated raw adapter — synthetic boundary, not provider proof', () => {
  it('actually loads module and has no import requests, public fallback or global config writes', () => {
    expect(createPrivateCloudinaryAdapter).toBeTypeOf('function');
    const source = readFileSync(new URL('./privateCloudinaryAdapter.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/(?:storagePut|storageGet|from ['"]\.\.\/storage|process\.env\.|from ['"]dotenv|cloudinary\.config\(\s*\{)/);
    const h = harness(); expect(h.upload).not.toHaveBeenCalled(); expect(h.resource).not.toHaveBeenCalled(); expect(h.request).not.toHaveBeenCalled();
  });
  it('missing config is fail closed and performs no provider call', async () => {
    const sdk = harness(); const adapter = createPrivateCloudinaryAdapter({}, { sdk: { upload: sdk.upload, resource: sdk.resource, destroy: sdk.destroy, privateDownloadUrl: sdk.privateDownloadUrl } });
    expect(adapter.configurationReadiness?.()).toContain('PRIVATE_CLOUDINARY_SAME_ACCOUNT_NOT_CONFIRMED');
    await expect(adapter.assertPrivate()).rejects.toThrow('結果未知'); expect(sdk.resource).not.toHaveBeenCalled();
  });
  it('configuration alone never marks policy verified', async () => {
    const adapter = createPrivateCloudinaryAdapter({ expectedCloudName: credentials.cloudName, credentials });
    expect(adapter.configurationReadiness?.()).toEqual([]); expect(adapter.readiness()).toContain('PRIVATE_CLOUDINARY_POLICY_NOT_VERIFIED');
    await expect(adapter.assertPrivate()).rejects.toThrow('結果未知');
  });
  it('cached synthetic policy proof is bounded and cannot be confused with config=true', async () => {
    const h = harness(); expect(h.adapter.readiness()).not.toEqual([]); await h.adapter.assertPrivate(); expect(h.adapter.readiness()).toEqual([]);
    h.setTime(new Date(now.getTime() + 60000)); expect(h.adapter.readiness()).toContain('PRIVATE_CLOUDINARY_POLICY_NOT_VERIFIED');
    h.verifyPolicy.mockResolvedValueOnce({ ...receipt({ cloudName: credentials.cloudName, credentialSha256: '0'.repeat(64) }), evidenceSha256: 'bad' });
    await expect(h.adapter.assertPrivate()).rejects.toThrow('結果未知'); expect(h.upload).not.toHaveBeenCalled();
  });
  it.each(['checks', 'account', 'expiry', 'credential'] as const)('rejects invalid synthetic proof %s', async mode => {
    const h = harness(); h.verifyPolicy.mockImplementationOnce(async binding => {
      const p = receipt(binding);
      if (mode === 'checks') p.checks.anonymousOriginalDenied = false as unknown as true;
      if (mode === 'account') p.cloudName = 'wrong_cloud';
      if (mode === 'expiry') p.expiresAt = new Date(now.getTime() + 600001).toISOString();
      if (mode === 'credential') p.credentialSha256 = '0'.repeat(64);
      return p;
    });
    await expect(h.adapter.assertPrivate()).rejects.toThrow('結果未知'); expect(h.resource).not.toHaveBeenCalled();
  });
  it('pure ENV factory reuses existing names and does not infer same-account approval', () => {
    const mapped = privateCloudinaryConfigFromEnvironment({ CLOUDINARY_CLOUD_NAME: credentials.cloudName, CLOUDINARY_API_KEY: credentials.apiKey, CLOUDINARY_API_SECRET: credentials.apiSecret });
    expect(mapped.expectedCloudName).toBeUndefined(); expect(mapped.credentials).toEqual(credentials);
  });
  it('credential getter exactly preserves DB > explicit ENV priority and exception fallback', async () => {
    const env = { CLOUDINARY_CLOUD_NAME: 'env_cloud', CLOUDINARY_API_KEY: '111111', CLOUDINARY_API_SECRET: 'ENV_SYNTHETIC' };
    const setting = vi.fn(async (name: string) => ({ value: name === 'cloudinary_cloud_name' ? credentials.cloudName : name === 'cloudinary_api_secret' ? credentials.apiSecret : '' }));
    expect(await createPrivateCloudinaryCredentialGetter(env, setting)()).toEqual({ cloudName: credentials.cloudName, apiKey: '111111', apiSecret: credentials.apiSecret });
    expect(setting.mock.calls.map(c => c[0])).toEqual(['cloudinary_cloud_name', 'cloudinary_api_key', 'cloudinary_api_secret']);
    expect(await createPrivateCloudinaryCredentialGetter(env, async () => { throw new Error('FAKE_DB_UNAVAILABLE'); })()).toEqual({ cloudName: 'env_cloud', apiKey: '111111', apiSecret: 'ENV_SYNTHETIC' });
  });
  it('injected credentials exact cloud mismatch/rotation cannot keep old proof', async () => {
    const h = harness(); let c = credentials;
    const adapter = createPrivateCloudinaryAdapter({ expectedCloudName: credentials.cloudName }, { getCredentials: async () => c, verifyPolicy: h.verifyPolicy, clock: () => now });
    await adapter.assertPrivate(); expect(adapter.readiness()).toEqual([]);
    c = { ...credentials, cloudName: 'different_cloud' }; await expect(adapter.assertPrivate()).rejects.toThrow('結果未知'); expect(adapter.readiness()).toContain('PRIVATE_CLOUDINARY_CREDENTIALS_NOT_CONFIGURED');
    c = { ...credentials, apiSecret: 'ROTATED_SYNTHETIC_SECRET' }; await adapter.assertPrivate(); expect(h.verifyPolicy).toHaveBeenCalledTimes(2);
  });
  it.each(['public/a', '/private-verification/a', 'private-verification/../a', 'private-verification/a/./b', 'private-verification/a%2Fb', 'private-verification/a\\b', 'private-verification//a', 'private-verification/a.json', `private-verification/${'a'.repeat(240)}`])('rejects namespace/traversal without normalization %s', async bad => {
    const h = harness(); expect(() => validatePrivateCloudinaryKey(bad)).toThrow();
    await expect(h.adapter.put(bad, cipher, metadata)).rejects.toThrow(); await expect(h.adapter.get(bad, metadata)).rejects.toThrow(); await expect(h.adapter.delete(bad)).rejects.toThrow();
    expect(await h.adapter.inspect!(bad, metadata)).toEqual({ state: 'UNKNOWN' }); expect(h.resource).not.toHaveBeenCalled(); expect(h.upload).not.toHaveBeenCalled(); expect(h.destroy).not.toHaveBeenCalled();
  });
  it('put retains cipher bytes and exact key with authenticated raw/backup:false/no overwrite, only opaque/digests', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata);
    expect(h.assets.get(key)?.body).toEqual(cipher); const options = h.upload.mock.calls[0][1];
    expect(options).toMatchObject({ public_id: key, type: 'authenticated', resource_type: 'raw', overwrite: false, backup: false, cloud_name: credentials.cloudName, api_key: credentials.apiKey, api_secret: credentials.apiSecret, upload_prefix: 'https://api.cloudinary.com', return_delete_token: false, discard_original_filename: true });
    expect(Object.keys(options.context).sort()).toEqual(['pv_metadata_sha256', 'pv_payload_bytes', 'pv_payload_sha256', 'pv_schema', 'pv_write_nonce']);
    expect(JSON.stringify(options.context)).not.toContain('application_opaque'); expect(options.context.pv_payload_sha256).toBe(hash(cipher));
    expect(h.request).toHaveBeenCalledTimes(1); expect(h.resource.mock.calls.every(c => c[0] === key)).toBe(true);
  });
  it('warehouse binary photos are accepted without JSON parsing or transformations', async () => {
    const h = harness(), bytes = Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0xff, 0xd9]), k = 'private-verification/warehouse/4/8/opaque_random';
    const meta = { sha256: hash(bytes), 'package-id': '8', 'warehouse-id': '4' };
    await h.adapter.put(k, bytes, meta); expect(await h.adapter.get(k, meta)).toEqual(bytes); expect(h.upload.mock.calls[0][1]).not.toHaveProperty('transformation'); expect(h.upload.mock.calls[0][1]).not.toHaveProperty('format');
  });
  it('warehouse raw bytes cannot disagree with expected digest', async () => {
    const h = harness(); await expect(h.adapter.put('private-verification/warehouse/4/8/opaque_random', Buffer.from('synthetic_photo'), { sha256: 'a'.repeat(64), 'package-id': '8', 'warehouse-id': '4' })).rejects.toThrow(); expect(h.upload).not.toHaveBeenCalled(); expect(h.resource).not.toHaveBeenCalled();
  });
  it.each([0, 15001, Number.NaN])('invalid bounded timeout %s is configuration blocker', async timeoutMs => {
    const h = harness({ timeoutMs }); expect(h.adapter.configurationReadiness?.()).toContain('PRIVATE_CLOUDINARY_TIMEOUT_INVALID'); await expect(h.adapter.assertPrivate()).rejects.toThrow('結果未知'); expect(h.resource).not.toHaveBeenCalled();
  });
  it.each([{ ...metadata, fullName: 'SYNTHETIC_NAME' }, { ...metadata, sha256: 'not_hash' }, { ...metadata, application: 'a|b=c' }])('rejects PII/custom or invalid metadata before provider calls', async meta => {
    const h = harness(); await expect(h.adapter.put(key, cipher, meta)).rejects.toThrow(); expect(h.upload).not.toHaveBeenCalled(); expect(h.resource).not.toHaveBeenCalled();
  });
  it('rejects empty/oversize payload before provider calls', async () => {
    const h = harness(); await expect(h.adapter.put(key, Buffer.alloc(0), metadata)).rejects.toThrow(); await expect(h.adapter.put(key, Buffer.alloc(8 * 1024 * 1024 + 1), metadata)).rejects.toThrow(); expect(h.resource).not.toHaveBeenCalled();
  });
  it('existing exact original never overwrites or claims fresh write even matching bytes', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); h.upload.mockClear(); h.request.mockClear();
    await expect(h.adapter.put(key, cipher, metadata)).rejects.toThrow('結果未知'); expect(h.upload).not.toHaveBeenCalled(); expect(h.request).not.toHaveBeenCalled(); expect(h.assets.get(key)?.body).toEqual(cipher);
  });
  it('overwrite:false race returns existing original and remains UNKNOWN, never retry/delete', async () => {
    const h = harness(); h.upload.mockImplementationOnce(async () => ({ existing: true, secure_url: 'https://res.cloudinary.com/ANONYMOUS_NOT_SUCCESS' }));
    await expect(h.adapter.put(key, cipher, metadata)).rejects.toThrow('結果未知'); expect(h.upload).toHaveBeenCalledTimes(1); expect(h.destroy).not.toHaveBeenCalled();
  });
  it('upload 403 hides provider secrets and preserves one UNKNOWN attempt, never delete/retry', async () => {
    const h = harness(); h.upload.mockRejectedValueOnce({ http_code: 403, message: `https://api.cloudinary.com/SIGNED ${credentials.apiSecret}` });
    await expect(h.adapter.put(key, cipher, metadata)).rejects.toThrow('結果未知'); expect(h.upload).toHaveBeenCalledTimes(1); expect(h.destroy).not.toHaveBeenCalled();
  });
  it.each(['metadata', 'key', 'type', 'resource', 'bytes', 'anonymous', 'backup'] as const)('provider response %s mismatch is UNKNOWN, not success/fresh retry', async mode => {
    const h = harness(), original = h.upload.getMockImplementation()!;
    h.upload.mockImplementationOnce(async (...args) => {
      const v = await original(...args) as Asset;
      if (mode === 'metadata') v.context.custom.pv_metadata_sha256 = 'b'.repeat(64);
      if (mode === 'key') v.public_id = 'private-verification/other';
      if (mode === 'type') v.type = 'upload';
      if (mode === 'resource') v.resource_type = 'image';
      if (mode === 'bytes') v.bytes += 1;
      if (mode === 'anonymous') return { secure_url: 'https://res.cloudinary.com/PUBLIC_ONLY' };
      if (mode === 'backup') v.backup = true;
      return v;
    });
    await expect(h.adapter.put(key, cipher, metadata)).rejects.toThrow('結果未知'); expect(h.upload).toHaveBeenCalledTimes(1); expect(h.destroy).not.toHaveBeenCalled();
  });
  it('get returns ONLY Buffer with short-lived API URL confined to backend and explicit per-op credentials', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); const result = await h.adapter.get(key, metadata);
    expect(Buffer.isBuffer(result)).toBe(true); expect(result).toEqual(cipher);
    const [signedKey, format, options] = h.privateDownloadUrl.mock.calls.at(-1)!; expect(signedKey).toBe(key); expect(format).toBe(''); expect(options.expires_at - options.timestamp).toBe(30); expect(options).toMatchObject({ cloud_name: credentials.cloudName, api_key: credentials.apiKey, api_secret: credentials.apiSecret, type: 'authenticated', resource_type: 'raw' });
    const init = h.request.mock.calls.at(-1)![1]!; expect(init.redirect).toBe('error'); expect(init.signal).toBeDefined(); expect(init.headers).toEqual({ 'cache-control': 'no-store', 'accept-encoding': 'identity' });
    expect(result.toString()).not.toContain('api.cloudinary.com'); expect(result.toString()).not.toContain(credentials.apiSecret);
    expect(h.resource.mock.calls.every(c => c[1].api_key === credentials.apiKey && c[1].api_secret === credentials.apiSecret && c[1].cloud_name === credentials.cloudName)).toBe(true);
  });
  it.each(['https://res.cloudinary.com/signed/permanent', 'http://api.cloudinary.com/v1_1/synthetic_cloud/raw/download', 'https://api.cloudinary.com.evil.test/a', 'https://api.cloudinary.com/v1_1/wrong_cloud/raw/download', 'https://user:pass@api.cloudinary.com/a'])('rejects CDN/anonymous/HTTP/redirect target without network %s', async url => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); h.request.mockClear(); h.privateDownloadUrl.mockReturnValueOnce(url);
    await expect(h.adapter.get(key, metadata)).rejects.toThrow('結果未知'); expect(h.request).not.toHaveBeenCalled();
  });
  it.each(['hash', 'missingLength', 'largeLength', 'truncated', 'redirect', '403', 'encoded'] as const)('backend body %s never becomes success and raw URL/secret not exposed', async mode => {
    const h = harness(); await h.adapter.put(key, cipher, metadata);
    h.request.mockImplementationOnce(async () => {
      if (mode === '403') throw new Error(`FAKE403 https://api.cloudinary.com/SIGNED_SECRET ${credentials.apiSecret}`);
      if (mode === 'redirect') return new Response(null, { status: 302, headers: { location: 'https://evil.test/' } });
      const body = mode === 'hash' ? Buffer.alloc(cipher.length, 1) : mode === 'truncated' ? cipher.subarray(1) : cipher;
      const headers: Record<string, string> = mode === 'missingLength' ? {} : { 'content-length': mode === 'largeLength' ? String(8 * 1024 * 1024 + 1) : String(cipher.length) };
      if (mode === 'encoded') headers['content-encoding'] = 'gzip';
      return new Response(new Uint8Array(body), { headers });
    });
    let error: unknown; try { await h.adapter.get(key, metadata); } catch (e) { error = e; }
    expect(error).toBeDefined(); expect(String(error)).toContain('結果未知'); expect(String(error)).not.toContain('https://'); expect(String(error)).not.toContain(credentials.apiSecret);
  });
  it('backend actual bytes beyond declared limit cannot pass even with matching declared length', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata);
    h.request.mockResolvedValueOnce(new Response(new Uint8Array(Buffer.concat([cipher, Buffer.from('extra')])), { headers: { 'content-length': String(cipher.length) } }));
    await expect(h.adapter.get(key, metadata)).rejects.toThrow('結果未知');
  });
  it('metadata mismatch on read/inspect remains UNKNOWN without download', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); h.request.mockClear();
    await expect(h.adapter.get(key, { ...metadata, owner: '8' })).rejects.toThrow('結果未知'); expect(await h.adapter.inspect!(key, { ...metadata, owner: '8' })).toEqual({ state: 'UNKNOWN' }); expect(h.request).not.toHaveBeenCalled();
  });
  it('inspect exact 404 ABSENT, positive requires exact bytes/meta + hash, 403/transport/fake notfound UNKNOWN', async () => {
    const h = harness(); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'ABSENT' }); await h.adapter.put(key, cipher, metadata); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'PRESENT' });
    for (const e of [{ error: { http_code: 403 } }, new Error('not found 404'), { code: 'ENOTFOUND' }]) { h.resource.mockRejectedValueOnce(e); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'UNKNOWN' }); }
    h.assets.get(key)!.body.fill(0); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'UNKNOWN' });
  });
  it('object mutation between GET and resource confirmation is UNKNOWN', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); const original = h.request.getMockImplementation()!;
    h.request.mockImplementationOnce(async (...args) => { const response = await original(...args); h.assets.get(key)!.value.version++; return response; });
    await expect(h.adapter.get(key, metadata)).rejects.toThrow('結果未知');
  });
  it('bounded SDK/read timeout is UNKNOWN and never retries', async () => {
    const h = harness({ timeoutMs: 5 }); h.resource.mockImplementationOnce(() => new Promise(() => {})); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'UNKNOWN' }); expect(h.resource).toHaveBeenCalledTimes(1);
    const r = harness({ timeoutMs: 5 }); await r.adapter.put(key, cipher, metadata); r.request.mockImplementationOnce(() => new Promise(() => {})); await expect(r.adapter.get(key, metadata)).rejects.toThrow('結果未知');
  });
  it('fixed-key delete requires confirmed ok and subsequent exact ABSENT, no other key touched', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); const unrelated = 'ordinary-image/original'; h.assets.set(unrelated, structuredClone(h.assets.get(key)!));
    await h.adapter.delete(key); expect(h.assets.has(key)).toBe(false); expect(h.assets.has(unrelated)).toBe(true); expect(h.destroy.mock.calls).toHaveLength(1);
    expect(h.destroy.mock.calls[0]).toEqual([key, expect.objectContaining({ resource_type: 'raw', type: 'authenticated', invalidate: true, backup: false, cloud_name: credentials.cloudName, api_key: credentials.apiKey, api_secret: credentials.apiSecret })]);
    await h.adapter.delete(key); expect(h.destroy).toHaveBeenCalledTimes(1);
  });
  it('delete precheck 403 never executes deletion', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); h.resource.mockRejectedValueOnce({ error: { http_code: 403 } });
    await expect(h.adapter.delete(key)).rejects.toThrow('結果未知'); expect(h.destroy).not.toHaveBeenCalled(); expect(h.assets.has(key)).toBe(true);
  });
  it.each(['403', 'notFoundResult', 'stillPresent', 'post403'] as const)('delete %s unknown never retries or broadens purge', async mode => {
    const h = harness(); await h.adapter.put(key, cipher, metadata);
    if (mode === '403') h.destroy.mockRejectedValueOnce({ error: { http_code: 403, message: credentials.apiSecret } });
    if (mode === 'notFoundResult') h.destroy.mockResolvedValueOnce({ result: 'not found' });
    if (mode === 'stillPresent') h.destroy.mockResolvedValueOnce({ result: 'ok' });
    if (mode === 'post403') h.destroy.mockImplementationOnce(async k => { h.assets.delete(k); h.resource.mockRejectedValueOnce({ error: { http_code: 403 } }); return { result: 'ok' }; });
    await expect(h.adapter.delete(key)).rejects.toThrow('結果未知'); expect(h.destroy).toHaveBeenCalledTimes(1); expect(h.destroy.mock.calls[0][0]).toBe(key);
  });
  it('real installed SDK download helper uses explicit account credentials and leaves global config unchanged', async () => {
    const before = { ...cloudinary.config() }; const h = harness(); await h.adapter.put(key, cipher, metadata); expect(cloudinary.config()).toEqual(before);
    const signed = String(h.request.mock.calls.at(-1)![0]); expect(signed).toContain('/v1_1/synthetic_cloud/raw/download?'); expect(new URL(signed).searchParams.get('api_key')).toBe(credentials.apiKey);
  });
  it('default SDK boundary passes exact credentials to installed uploader/resource/destroy without config mutation', async () => {
    const h = harness(); const before = { ...cloudinary.config() };
    // Vitest selects the SDK's last callback overload, while the runtime calls its options overload.
    const resourceSpy = vi.spyOn(cloudinary.api, 'resource').mockImplementation(async (k, options) => h.resource(k, options as unknown as Parameters<PrivateCloudinarySdk['resource']>[1]));
    const uploadSpy = vi.spyOn(cloudinary.uploader, 'upload').mockImplementation(async (source, options) => await h.upload(source, options as unknown as Parameters<PrivateCloudinarySdk['upload']>[1]) as Awaited<ReturnType<typeof cloudinary.uploader.upload>>);
    const destroySpy = vi.spyOn(cloudinary.uploader, 'destroy').mockImplementation(async (k, options) => h.destroy(k, options as unknown as Parameters<PrivateCloudinarySdk['destroy']>[1]));
    const adapter = createPrivateCloudinaryAdapter({ expectedCloudName: credentials.cloudName, credentials }, { verifyPolicy: h.verifyPolicy, request: h.request, clock: () => now });
    await adapter.put(key, cipher, metadata); expect(await adapter.get(key, metadata)).toEqual(cipher); await adapter.delete(key);
    expect(uploadSpy).toHaveBeenCalledTimes(1); expect(destroySpy).toHaveBeenCalledTimes(1); expect(resourceSpy.mock.calls.every(c => (c[1] as unknown as { api_secret: string }).api_secret === credentials.apiSecret)).toBe(true);
    expect(cloudinary.config()).toEqual(before);
  });
  it('installed SDK global OAuth/proxy contamination is rejected, not used or overwritten', async () => {
    const h = harness(); const before = { ...cloudinary.config() };
    const resourceSpy = vi.spyOn(cloudinary.api, 'resource');
    const configSpy = vi.spyOn(cloudinary, 'config').mockReturnValue({ ...before, oauth_token: 'SYNTHETIC_GLOBAL_TOKEN_NOT_REAL' });
    const adapter = createPrivateCloudinaryAdapter({ expectedCloudName: credentials.cloudName, credentials }, { verifyPolicy: h.verifyPolicy, clock: () => now });
    expect(await adapter.inspect!(key, metadata)).toEqual({ state: 'UNKNOWN' }); expect(resourceSpy).not.toHaveBeenCalled();
    expect((configSpy.mock.calls as unknown[][]).every(c => c.length === 0)).toBe(true);
  });
  it.each(['put', 'delete'] as const)('bounded %s transport timeout preserves UNKNOWN and one attempt only', async operation => {
    const h = harness({ timeoutMs: 5 });
    if (operation === 'put') { h.upload.mockImplementationOnce(() => new Promise(() => {})); await expect(h.adapter.put(key, cipher, metadata)).rejects.toThrow('結果未知'); expect(h.upload).toHaveBeenCalledTimes(1); }
    else { await h.adapter.put(key, cipher, metadata); h.destroy.mockImplementationOnce(() => new Promise(() => {})); await expect(h.adapter.delete(key)).rejects.toThrow('結果未知'); expect(h.destroy).toHaveBeenCalledTimes(1); }
  });
  it('proof expiry during exact absent precheck prevents mutation', async () => {
    const h = harness(); h.resource.mockImplementationOnce(async () => { h.setTime(new Date(now.getTime() + 60000)); throw { error: { http_code: 404 } }; });
    await expect(h.adapter.put(key, cipher, metadata)).rejects.toThrow('結果未知'); expect(h.upload).not.toHaveBeenCalled();
  });
  it('short URL expiration during read never returns bytes', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); const original = h.request.getMockImplementation()!;
    h.request.mockImplementationOnce(async (...args) => { const response = await original(...args); h.setTime(new Date(now.getTime() + 30000)); return response; });
    await expect(h.adapter.get(key, metadata)).rejects.toThrow('結果未知');
  });
  it('duplicate signature query and wrong expiry are rejected before network', async () => {
    const h = harness(); await h.adapter.put(key, cipher, metadata); const original = h.privateDownloadUrl.getMockImplementation()!;
    for (const mode of ['duplicate', 'expiry']) {
      h.request.mockClear(); h.privateDownloadUrl.mockImplementationOnce((...args) => { const url = new URL(original(...args)); if (mode === 'duplicate') url.searchParams.append('signature', '0'.repeat(64)); else url.searchParams.set('expires_at', String(9999999999)); return url.href; });
      await expect(h.adapter.get(key, metadata)).rejects.toThrow('結果未知'); expect(h.request).not.toHaveBeenCalled();
    }
  });
});
