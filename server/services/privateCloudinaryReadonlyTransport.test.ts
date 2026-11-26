import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { v2 as cloudinary } from 'cloudinary';
import { createPrivateCloudinaryReadonlyTransport } from './privateCloudinaryReadonlyTransport';
import type { PrivateCloudinaryReadonlySetup } from './privateCloudinaryReadonlyVerifier';
// SYNTHETIC ONLY: no provider, environment, database, or formal-ready assertion.
const hash = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const credentials = { cloudName: 'synthetic_cloud', apiKey: '123456789', apiSecret: 'SYNTHETIC_SECRET_NOT_REAL' };
const now = new Date('2026-11-26T09:00:00Z'), payload = Buffer.from('NO_PII_TRANSPORT_UNIT_FIXTURE');
function setup(): PrivateCloudinaryReadonlySetup {
  return { source: 'FORMAL_SERVER_OWNED_VERIFICATION', approvalReference: 'opaque_scope_reference_0001', cloudName: credentials.cloudName,
    credentialSha256: hash(JSON.stringify([credentials.cloudName, credentials.apiKey, credentials.apiSecret])), setupVerifiedAt: '2026-11-26T08:00:00Z',
    anchor: { publicId: 'private-verification/verifier/anchor_random_token_0001', assetId: 'asset_fixture_0001', version: 7, payloadSha256: hash(payload), byteLength: payload.length, noPii: true, backupDisabledAtPut: true, authenticatedRawPut: true },
    deletedProbe: { publicId: 'private-verification/verifier/probe_random_token_0001', deletedAt: '2026-11-26T08:00:01Z', fixedSyntheticDeleteAbsent: true },
    anonymousOriginalUrl: 'https://res.cloudinary.com/synthetic_cloud/raw/authenticated/private-verification/verifier/anchor_random_token_0001',
    anonymousDerivedUrl: 'https://res.cloudinary.com/synthetic_cloud/raw/authenticated/w_1/private-verification/verifier/anchor_random_token_0001' };
}
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
function harness(extra: { timeoutMs?: number; fixed?: PrivateCloudinaryReadonlySetup } = {}) {
  const fixed = extra.fixed ?? setup(); let c = { ...credentials }, time = now;
  let resource: Record<string, unknown> = { public_id: fixed.anchor.publicId, asset_id: fixed.anchor.assetId, version: fixed.anchor.version, bytes: payload.length,
    resource_type: 'raw', type: 'authenticated', context: { custom: { pv_payload_sha256: hash(payload), pv_payload_bytes: String(payload.length) } },
    versions: [{ version_id: 'nonrestorable_0001', version: 7, format: '', size: payload.length, time: '2026-11-26T08:00:00Z', restorable: false }] };
  const getCredentials = vi.fn(async () => ({ ...c }));
  const request = vi.fn<typeof fetch>(async (input, init) => {
    const u = new URL(String(input));
    expect(init).toMatchObject({ method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store' });
    expect(new Headers(init?.headers).get('accept-encoding')).toBe('identity');
    if (u.hostname === 'res.cloudinary.com') return new Response(null, { status: 404 });
    if (u.pathname.endsWith('/config')) return json({ cloud_name: credentials.cloudName, settings: { folder_mode: 'dynamic' } });
    if (u.pathname.endsWith('/raw/download')) return new Response(new Uint8Array(payload), { headers: { 'content-length': String(payload.length) } });
    if (decodeURIComponent(u.pathname).endsWith(fixed.deletedProbe.publicId)) return json({ error: { message: 'Resource not found' } }, 404);
    return json(resource);
  });
  const transport = createPrivateCloudinaryReadonlyTransport(fixed, { getCredentials, request, clock: () => time, timeoutMs: extra.timeoutMs });
  return { fixed, transport, request, getCredentials, binding: { cloudName: fixed.cloudName, credentialSha256: fixed.credentialSha256, anchorPublicId: fixed.anchor.publicId },
    setResource: (v: Record<string, unknown>) => { resource = v; }, resource: () => resource, setCredentials: (v: typeof credentials) => { c = v; }, setTime: (v: Date) => { time = v; } };
}
async function safeReject(work: Promise<unknown>) {
  let error: unknown; try { await work; } catch (e) { error = e; }
  expect(error).toBeInstanceOf(Error); expect(String(error)).toMatch(/PRIVATE_CLOUDINARY_/);
  expect(String(error)).not.toContain('https://'); expect(String(error)).not.toContain(credentials.apiSecret);
  expect((error as Error).cause).toBeUndefined();
}
describe('readonly Cloudinary transport — synthetic tests, not formal evidence', () => {
  it('pure construction and exact four readonly methods; no credentials or network at construction', () => {
    const h = harness(); expect(h.request).not.toHaveBeenCalled(); expect(h.getCredentials).not.toHaveBeenCalled();
    expect(Object.keys(h.transport).sort()).toEqual(['readAnchor', 'readAnonymous', 'readDeletedProbe', 'readScopedStoragePolicy']);
    const source = readFileSync(new URL('./privateCloudinaryReadonlyTransport.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/process\.env|dotenv|cloudinary\.config|uploader|\.upload\(|\.destroy\(|method:\s*['"](?:PUT|POST|DELETE|HEAD)/);
  });
  it('config cloud_name only and exact anchor versions=true; mixed public-image account not globally restricted', async () => {
    const h = harness(); expect(await h.transport.readScopedStoragePolicy(h.binding)).toEqual({ ...h.binding, resourceType: 'raw', deliveryType: 'authenticated', restorableBackupVersions: 0 });
    expect(h.request.mock.calls.map(c => String(c[0]))).toEqual([`https://api.cloudinary.com/v1_1/synthetic_cloud/config?settings=true`, `https://api.cloudinary.com/v1_1/synthetic_cloud/resources/raw/authenticated/${encodeURIComponent(h.fixed.anchor.publicId)}?versions=true`]);
    expect(h.getCredentials.mock.calls.length).toBeGreaterThanOrEqual(4);
    for (const call of h.request.mock.calls) expect(new Headers(call[1]?.headers).get('authorization')).toBe(`Basic ${Buffer.from(`${credentials.apiKey}:${credentials.apiSecret}`).toString('base64')}`);
  });
  it('downloads real full bytes between matching exact resources; local sha256 equals installed SDK2.9 explicit signature_version2', async () => {
    const before = { ...cloudinary.config() }, h = harness();
    expect(await h.transport.readAnchor(h.fixed.anchor.publicId)).toMatchObject({ publicId: h.fixed.anchor.publicId, assetId: h.fixed.anchor.assetId, version: 7, backup: false, bytes: new Uint8Array(payload) });
    expect(h.request).toHaveBeenCalledTimes(3);
    const call = h.request.mock.calls[1], u = new URL(String(call[0]));
    const explicit = { cloud_name: credentials.cloudName, api_key: credentials.apiKey, api_secret: credentials.apiSecret, resource_type: 'raw' as const, type: 'authenticated' as const, upload_prefix: 'https://api.cloudinary.com', signature_algorithm: 'sha256', signature_version: 2, attachment: true, timestamp: now.getTime() / 1000, expires_at: now.getTime() / 1000 + 30 };
    const sdkUrl = new URL(cloudinary.utils.private_download_url(h.fixed.anchor.publicId, '', explicit));
    expect(u.origin + u.pathname).toBe(sdkUrl.origin + sdkUrl.pathname); expect(Object.fromEntries(u.searchParams)).toEqual(Object.fromEntries(sdkUrl.searchParams));
    expect(new Headers(call[1]?.headers).has('authorization')).toBe(false); expect(cloudinary.config()).toEqual(before);
  });
  it.each([401, 403, 404])('anonymous actual GET empty %s passes with NO auth/key/secret and no HEAD', async status => {
    const h = harness(); h.request.mockResolvedValueOnce(new Response(null, { status }));
    expect(await h.transport.readAnonymous(h.fixed.anonymousOriginalUrl)).toEqual({ status, redirected: false, bodyBytes: 0 });
    const [url, init] = h.request.mock.calls[0]; expect(String(url)).toBe(h.fixed.anonymousOriginalUrl);
    expect(new Headers(init?.headers).has('authorization')).toBe(false); expect(JSON.stringify(init)).not.toContain(credentials.apiKey); expect(JSON.stringify(init)).not.toContain(credentials.apiSecret);
  });
  it('anonymous empty streamed body must be read to EOF', async () => {
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => controller.close());
    const h = harness(); h.request.mockResolvedValueOnce(new Response(new ReadableStream({ pull }), { status: 403 }));
    await h.transport.readAnonymous(h.fixed.anonymousDerivedUrl); expect(pull).toHaveBeenCalled();
  });
  it.each([true, false])('nonempty anonymous denial (%s declared length) is explicit interface blocker, never fake0', async length => {
    const h = harness(); h.request.mockResolvedValueOnce(new Response('Denied', { status: 403, headers: length ? { 'content-length': '6' } : {} }));
    await expect(h.transport.readAnonymous(h.fixed.anonymousOriginalUrl)).rejects.toThrow('PRIVATE_CLOUDINARY_ANONYMOUS_NONEMPTY_BODY');
    expect(h.request).toHaveBeenCalledTimes(1);
  });
  it('exact parsed provider error plus actual HTTP404 means deleted', async () => {
    const h = harness(); expect(await h.transport.readDeletedProbe(h.fixed.deletedProbe.publicId)).toEqual({ publicId: h.fixed.deletedProbe.publicId, structuredProviderHttpCode: 404 });
  });
  it.each(['thrown404', 'text404', 'jsonString', 'missingEnvelope', 'wrongCode', 'wrongKey', 'http403', 'http200'])('deleted %s is UNKNOWN, no retries', async mode => {
    const h = harness();
    if (mode === 'thrown404') h.request.mockRejectedValueOnce({ error: { http_code: 404 }, message: credentials.apiSecret });
    else if (mode === 'text404') h.request.mockResolvedValueOnce(new Response('Not found 404', { status: 404 }));
    else if (mode === 'jsonString') h.request.mockResolvedValueOnce(json('Not found', 404));
    else if (mode === 'missingEnvelope') h.request.mockResolvedValueOnce(json({ message: 'Not found' }, 404));
    else if (mode === 'wrongCode') h.request.mockResolvedValueOnce(json({ error: { message: 'Not found', http_code: 403 } }, 404));
    else if (mode === 'wrongKey') h.request.mockResolvedValueOnce(json({ public_id: 'other', error: { message: 'Not found' } }, 404));
    else h.request.mockResolvedValueOnce(json({ error: { message: 'Not found' } }, mode === 'http403' ? 403 : 200));
    await safeReject(h.transport.readDeletedProbe(h.fixed.deletedProbe.publicId)); expect(h.request).toHaveBeenCalledTimes(1);
  });
  it.each(['missing', 'object', 'restorable', 'unknown', 'nullEntry', 'missingVersionId', 'nextCursor', 'nestedCursor', 'badSize'])('versions %s cannot fabricate backup0', async mode => {
    const h = harness(), r = structuredClone(h.resource());
    if (mode === 'missing') delete r.versions;
    else if (mode === 'object') r.versions = {};
    else if (mode === 'nextCursor') r.next_cursor = '';
    else if (mode === 'nullEntry') r.versions = [null];
    else { const v = (r.versions as Record<string, unknown>[])[0];
      if (mode === 'restorable') v.restorable = true;
      if (mode === 'unknown') delete v.restorable;
      if (mode === 'missingVersionId') delete v.version_id;
      if (mode === 'nestedCursor') v.next_cursor = 'next';
      if (mode === 'badSize') v.size = '1'; }
    h.setResource(r); await safeReject(h.transport.readScopedStoragePolicy(h.binding)); expect(h.request).toHaveBeenCalledTimes(2);
  });
  it('official versions[].version canonical positive numeric string is accepted without coercing malformed values', async () => {
    const h = harness(), r = structuredClone(h.resource());
    (r.versions as Record<string, unknown>[])[0].version = '1312461204'; h.setResource(r);
    await h.transport.readScopedStoragePolicy(h.binding);
  });
  it.each(['0', '01', '+1', ' 1', '1 ', '1e3', '1.0', '-1', '9007199254740992', true, null, {}])('malformed versions version %s rejected', async version => {
    const h = harness(), r = structuredClone(h.resource());
    (r.versions as Record<string, unknown>[])[0].version = version; h.setResource(r);
    await safeReject(h.transport.readScopedStoragePolicy(h.binding));
  });
  it('unknown missing raw versions format is blocked instead of inventing a format', async () => {
    const h = harness(), r = structuredClone(h.resource());
    delete (r.versions as Record<string, unknown>[])[0].format; h.setResource(r);
    await safeReject(h.transport.readScopedStoragePolicy(h.binding));
  });
  it('explicit empty versions allowed only with retained upload fact; missing backup alone is not policy', async () => {
    const h = harness(); h.setResource({ ...h.resource(), versions: [] }); await h.transport.readScopedStoragePolicy(h.binding);
    const bad = setup(); bad.anchor.backupDisabledAtPut = false as unknown as true;
    const b = harness({ fixed: bad }); await safeReject(b.transport.readScopedStoragePolicy(b.binding)); expect(b.request).not.toHaveBeenCalled();
  });
  it.each(['public_id', 'asset_id', 'version', 'bytes', 'resource_type', 'type', 'backup', 'access_control', 'payload'])('resource crosscheck %s rejects', async field => {
    const h = harness(), r = { ...h.resource() };
    if (field === 'payload') r.context = { custom: { pv_payload_sha256: '0'.repeat(64), pv_payload_bytes: String(payload.length) } };
    else r[field] = field === 'backup' ? true : field === 'access_control' ? [{}] : 'wrong';
    h.setResource(r); await safeReject(h.transport.readAnchor(h.fixed.anchor.publicId)); expect(h.request).toHaveBeenCalledTimes(1);
  });
  it.each(['cloud', 'key', 'secret', 'getterError'])('credential %s fails EVERY method before request', async field => {
    const h = harness(); if (field === 'getterError') h.getCredentials.mockRejectedValue(new Error(credentials.apiSecret));
    else h.setCredentials({ ...credentials, ...(field === 'cloud' ? { cloudName: 'other' } : field === 'key' ? { apiKey: '987654321' } : { apiSecret: 'ROTATED_SECRET' }) });
    for (const work of [() => h.transport.readAnchor(h.fixed.anchor.publicId), () => h.transport.readAnonymous(h.fixed.anonymousOriginalUrl), () => h.transport.readDeletedProbe(h.fixed.deletedProbe.publicId), () => h.transport.readScopedStoragePolicy(h.binding)]) await safeReject(work());
    expect(h.request).not.toHaveBeenCalled();
  });
  it('rotation during request rejected before any following network or observation release', async () => {
    const h = harness(); h.request.mockImplementationOnce(async () => { h.setCredentials({ ...credentials, apiSecret: 'ROTATED_SECRET' }); return json({ cloud_name: credentials.cloudName }); });
    await safeReject(h.transport.readScopedStoragePolicy(h.binding)); expect(h.request).toHaveBeenCalledTimes(1);
  });
  it('same-account URLs and IDs frozen against caller mutations; no unapproved URL forwarded', async () => {
    const fixed = setup(), h = harness({ fixed }); const old = fixed.anonymousOriginalUrl, key = fixed.anchor.publicId;
    fixed.anchor.publicId = 'private-verification/verifier/evil_token_00000001'; fixed.anonymousOriginalUrl = 'https://evil.invalid/';
    await h.transport.readAnonymous(old); await safeReject(h.transport.readAnonymous(fixed.anonymousOriginalUrl));
    await safeReject(h.transport.readAnchor(fixed.anchor.publicId)); expect(key).not.toBe(fixed.anchor.publicId); expect(h.request).toHaveBeenCalledTimes(1);
  });
  it.each(['https://api.cloudinary.com/a', 'https://res.cloudinary.com.evil.invalid/a', 'https://user:pass@res.cloudinary.com/a', 'http://res.cloudinary.com/a', 'https://res.cloudinary.com/synthetic_cloud/raw/authenticated/x?signature=secret'])('unapproved anonymous URL %s no network', async url => {
    const h = harness(); await safeReject(h.transport.readAnonymous(url)); expect(h.request).not.toHaveBeenCalled();
  });
  it.each(['hash', 'truncated', 'oversize', 'missingLength', 'encoded', 'redirect', 'responseUrl', 'expired', 'providerError'])('backend %s rejected without URL/cause/secret leak', async mode => {
    const h = harness(); const base = h.request.getMockImplementation()!;
    h.request.mockImplementation(async (input, init) => {
      if (!String(input).includes('/raw/download')) return base(input, init);
      if (mode === 'providerError') throw new Error(`https://api.cloudinary.com/secret?key=${credentials.apiSecret}`, { cause: 'unsafe' });
      if (mode === 'redirect') return new Response(null, { status: 302 });
      if (mode === 'expired') h.setTime(new Date(now.getTime() + 30000));
      const body = mode === 'hash' ? Buffer.alloc(payload.length, 1) : mode === 'truncated' ? payload.subarray(1) : mode === 'oversize' ? Buffer.concat([payload, Buffer.from('x')]) : payload;
      const response = new Response(new Uint8Array(body), { headers: { ...(mode === 'missingLength' ? {} : { 'content-length': String(payload.length) }), ...(mode === 'encoded' ? { 'content-encoding': 'gzip' } : {}) } });
      if (mode === 'responseUrl') Object.defineProperty(response, 'url', { value: 'https://evil.invalid' }); return response;
    });
    await safeReject(h.transport.readAnchor(h.fixed.anchor.publicId)); expect(h.request).toHaveBeenCalledTimes(2);
  });
  it('resource mutation after download never passes consistency check', async () => {
    const h = harness(), base = h.request.getMockImplementation()!;
    h.request.mockImplementation(async (i, init) => { const r = await base(i, init); if (String(i).includes('/raw/download')) h.setResource({ ...h.resource(), versions: [] }); return r; });
    await safeReject(h.transport.readAnchor(h.fixed.anchor.publicId)); expect(h.request).toHaveBeenCalledTimes(3);
  });
  it.each([0, 15001, NaN])('invalid timeout %s no requests', async timeoutMs => {
    const h = harness({ timeoutMs }); await safeReject(h.transport.readAnonymous(h.fixed.anonymousOriginalUrl)); expect(h.request).not.toHaveBeenCalled();
  });
  it('credential getter and fetch hang bounded with abort/no retry', async () => {
    const h = harness({ timeoutMs: 10 }); h.getCredentials.mockImplementation(() => new Promise(() => {}));
    await safeReject(h.transport.readAnchor(h.fixed.anchor.publicId)); expect(h.request).not.toHaveBeenCalled();
    const b = harness({ timeoutMs: 10 }); b.request.mockImplementation(() => new Promise(() => {}));
    await safeReject(b.transport.readDeletedProbe(b.fixed.deletedProbe.publicId)); expect(b.request).toHaveBeenCalledTimes(1); expect(b.request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
  it('hanging stream bounded and cancelled; JSON oversized/malformed cannot pass', async () => {
    const h = harness({ timeoutMs: 10 }), cancel = vi.fn();
    h.request.mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), { status: 404 }));
    await safeReject(h.transport.readAnonymous(h.fixed.anonymousOriginalUrl)); expect(cancel).toHaveBeenCalled();
    for (const response of [new Response('x'.repeat(256 * 1024 + 1), { headers: { 'content-type': 'application/json' } }), new Response('{', { headers: { 'content-type': 'application/json' } })]) {
      const b = harness(); b.request.mockResolvedValueOnce(response); await safeReject(b.transport.readScopedStoragePolicy(b.binding)); expect(b.request).toHaveBeenCalledTimes(1);
    }
  });
});
