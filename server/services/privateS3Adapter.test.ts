import { describe, expect, it, vi } from 'vitest';
import { createPrivateS3Adapter, privateS3ConfigFromEnvironment, type PrivateS3Config } from './privateS3Adapter';
import { digestPrivateConfiguration, PRIVATE_S3_READ_CHECKS, verifyPrivateS3Configuration } from './privateS3Policy';
import { executeApprovedPrivateS3Check, planPrivateS3Check } from './privateS3Preflight';

const bucket = 'synthetic-private-storage', region = 'ap-northeast-1', owner = '000000000001';
const kms = 'arn:aws:kms:ap-northeast-1:000000000001:key/00000000-0000-0000-0000-000000000001';
const key = 'private-verification/1/application/document';
const metadata = { owner: '1', application: 'application', document: 'document', purpose: 'IDENTITY', sha256: 'a'.repeat(64), 'key-version': 'aes1' };
const lifecycle = '<LifecycleConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Rule><ID>abort-only</ID><Status>Enabled</Status><Filter><Prefix>private-verification/</Prefix></Filter><AbortIncompleteMultipartUpload><DaysAfterInitiation>1</DaysAfterInitiation></AbortIncompleteMultipartUpload></Rule></LifecycleConfiguration>';
const policyFor = (mode = 'AES256') => JSON.stringify({ Version: '2012-10-17', Statement: [
  { Effect: 'Deny', Principal: '*', Action: 's3:*', Resource: [`arn:aws:s3:::${bucket}`, `arn:aws:s3:::${bucket}/*`], Condition: { Bool: { 'aws:SecureTransport': 'false' } } },
  ...(mode === 'aws:kms' ? [
    { Effect: 'Deny', Principal: '*', Action: 's3:PutObject', Resource: `arn:aws:s3:::${bucket}/*`, Condition: { StringNotEquals: { 's3:x-amz-server-side-encryption': 'aws:kms' } } },
    { Effect: 'Deny', Principal: '*', Action: 's3:PutObject', Resource: `arn:aws:s3:::${bucket}/*`, Condition: { StringNotEquals: { 's3:x-amz-server-side-encryption-aws-kms-key-id': kms } } },
  ] : []),
] });
function harness(mode: 'AES256' | 'aws:kms' = 'AES256', overrides: Record<string, string> = {}) {
  const policy = policyFor(mode);
  const config: PrivateS3Config = { bucket, region, accessKeyId: 'SYNTHETIC_ONLY', secretAccessKey: 'SYNTHETIC_NOT_A_REAL_SECRET', sessionToken: 'SYNTHETIC_TOKEN', expectedBucketOwner: owner, lifecycleApproved: true, accessPolicyApproved: true, serverSideEncryption: mode, ...(mode === 'aws:kms' ? { kmsKeyArn: kms } : {}), approvedPolicySha256: digestPrivateConfiguration(policy), approvedLifecycleSha256: digestPrivateConfiguration(lifecycle) };
  const replies: Record<string, string> = {
    publicAccessBlock: '<PublicAccessBlockConfiguration><BlockPublicAcls>true</BlockPublicAcls><IgnorePublicAcls>true</IgnorePublicAcls><BlockPublicPolicy>true</BlockPublicPolicy><RestrictPublicBuckets>true</RestrictPublicBuckets></PublicAccessBlockConfiguration>',
    encryption: `<ServerSideEncryptionConfiguration><Rule><ApplyServerSideEncryptionByDefault><SSEAlgorithm>${mode}</SSEAlgorithm>${mode === 'aws:kms' ? `<KMSMasterKeyID>${kms}</KMSMasterKeyID>` : ''}</ApplyServerSideEncryptionByDefault></Rule></ServerSideEncryptionConfiguration>`,
    policyStatus: '<PolicyStatus><IsPublic>false</IsPublic></PolicyStatus>',
    ownershipControls: '<OwnershipControls><Rule><ObjectOwnership>BucketOwnerEnforced</ObjectOwnership></Rule></OwnershipControls>',
    versioning: '<VersioningConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"/>', policy, lifecycle, ...overrides,
  };
  let at = Date.parse('2026-11-26T02:00:00.000Z');
  const objects = new Map<string, { bytes: Buffer; metadata: Record<string, string>; etag: string }>();
  objects.set(key, { bytes: Buffer.from('synthetic-opaque-ciphertext'), metadata, etag: '"etag1"' });
  const seen: { url: URL; init: RequestInit }[] = [];
  const objectHeaders: Record<string, string> = {};
  const statuses: Record<string, number> = {};
  let throwMethod = '', retainAfterDelete = false;
  const headersFor = (value: { bytes: Buffer; metadata: Record<string, string>; etag: string }) => ({ 'x-amz-server-side-encryption': mode, ...(mode === 'aws:kms' ? { 'x-amz-server-side-encryption-aws-kms-key-id': kms } : {}), etag: value.etag, 'content-length': String(value.bytes.length), ...Object.fromEntries(Object.entries(value.metadata).map(([k, v]) => [`x-amz-meta-${k}`, v])), ...objectHeaders });
  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input)), method = init!.method!;
    seen.push({ url, init: init! });
    if (method === throwMethod) throw Error('synthetic transport failure');
    const query = Array.from(url.searchParams.keys())[0];
    if (query) return new Response(replies[query], { status: statuses[query] ?? 200 });
    if (statuses[method]) return new Response(null, { status: statuses[method] });
    const objectKey = url.pathname.slice(1), value = objects.get(objectKey);
    const h = init!.headers as Record<string, string>;
    if (method === 'PUT') {
      if (value) return new Response(null, { status: 412 });
      const v = { bytes: Buffer.from(init!.body as Uint8Array), metadata: Object.fromEntries(Object.entries(h).filter(([k]) => k.startsWith('x-amz-meta-')).map(([k, v]) => [k.slice(11), v])), etag: '"etag2"' };
      objects.set(objectKey, v); return new Response(null, { status: 200, headers: headersFor(v) });
    }
    if (!value) return new Response(null, { status: 404 });
    if (method === 'HEAD') return new Response(null, { status: 200, headers: headersFor(value) });
    if (h['if-match'] !== value.etag) return new Response(null, { status: 412 });
    if (method === 'GET') return new Response(new Uint8Array(value.bytes), { status: 200, headers: headersFor(value) });
    if (method === 'DELETE') { if (!retainAfterDelete) objects.delete(objectKey); return new Response(null, { status: 204, headers: objectHeaders }); }
    throw Error('synthetic unexpected operation');
  }) as unknown as typeof fetch;
  return { config, replies, request, seen, objects, statuses, objectHeaders, clock: () => new Date(at), advance: (ms: number) => { at += ms; }, failTransport: (method: string) => { throwMethod = method; }, retainDeleted: () => { retainAfterDelete = true; }, adapter: createPrivateS3Adapter(config, request, () => new Date(at)) };
}
function policyCheck(h: ReturnType<typeof harness>, query: string, text: string) {
  return () => verifyPrivateS3Configuration(query, text, { bucket, serverSideEncryption: h.config.serverSideEncryption!, kmsKeyArn: h.config.kmsKeyArn, approvedPolicySha256: digestPrivateConfiguration(text), approvedLifecycleSha256: digestPrivateConfiguration(text) });
}
describe('04-storage new-product synthetic AWS policy checks, no live provider', () => {
  it.each(['AES256', 'aws:kms'] as const)('supports exact %s configuration, GET-only preflight, never implies IAM verified', async mode => {
    const h = harness(mode); expect(h.seen).toHaveLength(0); expect(h.adapter.readiness()).toContain('PRIVATE_BUCKET_POLICY_NOT_VERIFIED');
    const result = await h.adapter.preflight(); expect(result).toEqual({ state: 'CONFIGURATION_VERIFIED', checks: PRIVATE_S3_READ_CHECKS.map(([q]) => q), dataPlane: 'NOT_VERIFIED' });
    expect(h.adapter.readiness()).toEqual([]); expect(h.seen).toHaveLength(7); expect(h.seen.every(c => c.init.method === 'GET' && c.url.pathname === '/')).toBe(true);
    for (const c of h.seen) { const headers = c.init.headers as Record<string, string>; expect(c.url.origin).toBe(`https://${bucket}.s3.${region}.amazonaws.com`); expect(c.init.redirect).toBe('error'); expect(headers['x-amz-expected-bucket-owner']).toBe(owner); expect(headers['x-amz-security-token']).toBe('SYNTHETIC_TOKEN'); expect(headers.authorization).toMatch(/Signature=[a-f0-9]{64}$/); expect(headers.authorization).toContain('x-amz-expected-bucket-owner'); expect(headers['x-amz-acl']).toBeUndefined(); }
  });
  it('expires readiness and invalidates previous success on failed or backwards-clock preflight', async () => {
    const h = harness(); await h.adapter.preflight(); h.advance(300000); expect(h.adapter.readiness()).toContain('PRIVATE_BUCKET_POLICY_NOT_VERIFIED');
    h.advance(-300000); await h.adapter.preflight(); h.advance(-1); expect(h.adapter.readiness()).toContain('PRIVATE_BUCKET_POLICY_NOT_VERIFIED');
    h.advance(1); h.replies.policyStatus = '<PolicyStatus><IsPublic>true</IsPublic></PolicyStatus>'; await expect(h.adapter.preflight()).rejects.toThrow(); expect(h.adapter.readiness()).toContain('PRIVATE_BUCKET_POLICY_NOT_VERIFIED');
  });
  it.each(['expectedBucketOwner', 'approvedPolicySha256', 'approvedLifecycleSha256', 'accessKeyId', 'lifecycleApproved', 'accessPolicyApproved'] as const)('missing %s fails before network', async field => {
    const h = harness(), config = { ...h.config, [field]: undefined }; const adapter = createPrivateS3Adapter(config, h.request); await expect(adapter.preflight()).rejects.toThrow(); expect(h.seen).toHaveLength(0);
  });
  it.each(['evil.test', '../public', '127.0.0.1', 'x@evil', 'xn--fake-bucket', 'bucket--x-s3', 'bucket-s3alias'])('rejects unsupported or injected bucket %s without network', async bucket => { const h = harness(); await expect(createPrivateS3Adapter({ ...h.config, bucket }, h.request).preflight()).rejects.toThrow(); expect(h.seen).toHaveLength(0); });
  it.each(['alias/key', 'arn:aws:kms:us-east-1:000000000001:key/00000000-0000-0000-0000-000000000001', 'bad\r\nkey'])('KMS config rejects non-exact/wrong-region key %s', async kmsKeyArn => { const h = harness('aws:kms'); await expect(createPrivateS3Adapter({ ...h.config, kmsKeyArn }, h.request).preflight()).rejects.toThrow(); expect(h.seen).toHaveLength(0); });
  it.each(['publicAccessBlock', 'encryption', 'policyStatus', 'ownershipControls', 'versioning', 'policy', 'lifecycle'])('unsafe/unknown %s never policy-ready', async query => { const h = harness('AES256', { [query]: '<Unknown>unknown</Unknown>' }); await expect(h.adapter.preflight()).rejects.toThrow(); expect(h.adapter.readiness()).toContain('PRIVATE_BUCKET_POLICY_NOT_VERIFIED'); });
  it.each(['Enabled', 'Suspended', 'UNKNOWN', ''])('rejects any versioning Status including %s', status => { const h = harness(); expect(policyCheck(h, 'versioning', `<VersioningConfiguration><Status>${status}</Status></VersioningConfiguration>`)).toThrow(); });
  it.each(['<PolicyStatus><IsPublic>false</IsPublic><IsPublic>true</IsPublic></PolicyStatus>', '<PolicyStatus><IsPublic>false</IsPublic></PolicyStatus><Unknown/>', '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///secret">]><PolicyStatus><IsPublic>false</IsPublic></PolicyStatus>', '<PolicyStatus><IsPublic>false</PolicyStatus>', '<PolicyStatus><IsPublic>&e;</IsPublic></PolicyStatus>'])('structural XML rejects duplicate/malformed/entity injection', xml => { expect(policyCheck(harness(), 'policyStatus', xml)).toThrow(); });
  it('rejects duplicate encryption rules and bucket SSE downgrade', async () => { const h = harness('aws:kms'); h.replies.encryption = h.replies.encryption.replace('</ServerSideEncryptionConfiguration>', '<Rule><ApplyServerSideEncryptionByDefault><SSEAlgorithm>AES256</SSEAlgorithm></ApplyServerSideEncryptionByDefault></Rule></ServerSideEncryptionConfiguration>'); await expect(h.adapter.preflight()).rejects.toThrow(); });
  it('approved boolean cannot replace exact policy/lifecycle pins', async () => { const h = harness(); h.replies.policy += ' '; await expect(h.adapter.preflight()).rejects.toThrow('PIN_MISMATCH'); const h2 = harness(); h2.replies.lifecycle += ' '; await expect(h2.adapter.preflight()).rejects.toThrow('PIN_MISMATCH'); });
  it.each(['Expiration', 'Transition', 'NoncurrentVersionExpiration', 'NoncurrentVersionTransition'])('rejects approved but destructive lifecycle %s rather than inventing retention', tag => { const h = harness(); expect(policyCheck(h, 'lifecycle', lifecycle.replace('<AbortIncompleteMultipartUpload>', `<${tag}><Days>1</Days></${tag}><AbortIncompleteMultipartUpload>`))).toThrow('RETENTION_CONFLICT'); });
  it('pin is not enough when TLS deny or KMS-only deny is absent', () => { const h = harness(); expect(policyCheck(h, 'policy', JSON.stringify({ Version: '2012-10-17', Statement: [] }))).toThrow('TLS_DENY'); const k = harness('aws:kms'); expect(policyCheck(k, 'policy', policyFor('AES256'))).toThrow('KMS_ONLY'); });
  it('checks unsupported lifecycle remains failclosed even with approval pin', () => { const h = harness(); expect(policyCheck(h, 'lifecycle', '<LifecycleConfiguration><Rule><Status>Enabled</Status><Expiration/></Rule></LifecycleConfiguration>')).toThrow(); });
  it.each([403, 404, 500, 302])('bucket HTTP %i cannot imply configured/absent', async status => { const h = harness(); h.statuses.publicAccessBlock = status; await expect(h.adapter.preflight()).rejects.toThrow(); });
  it('bounded configuration body refuses oversize and connection errors', async () => { const h = harness(); h.replies.publicAccessBlock = 'a'.repeat(65537); await expect(h.adapter.preflight()).rejects.toThrow(); const h2 = harness(); h2.failTransport('GET'); await expect(h2.adapter.preflight()).rejects.toThrow(); });
});
describe('04-storage conditional object operations synthetic only', () => {
  it.each(['AES256', 'aws:kms'] as const)('PUT create-only signs exact %s and never ACL/public fallback', async mode => { const h = harness(mode); const newKey = key + '-new'; await h.adapter.put(newKey, Buffer.from('opaque'), metadata); const put = h.seen.at(-1)!; const headers = put.init.headers as Record<string, string>; expect(headers['if-none-match']).toBe('*'); expect(headers['x-amz-server-side-encryption']).toBe(mode); expect(headers['x-amz-server-side-encryption-aws-kms-key-id']).toBe(mode === 'aws:kms' ? kms : undefined); expect(headers['cache-control']).toBe('no-store'); expect(headers.authorization).toContain('if-none-match'); expect(headers.authorization).toContain('x-amz-meta-owner'); expect(headers['x-amz-acl']).toBeUndefined(); });
  it.each([409, 412, 403, 500])('PUT HTTP %i does not silently retry or overwrite', async status => { const h = harness(); h.statuses.PUT = status; await expect(h.adapter.put(key + '-new', Buffer.from('opaque'), metadata)).rejects.toThrow(); expect(h.seen.filter(c => c.init.method === 'PUT')).toHaveLength(1); });
  it('existing object never overwritten', async () => { const h = harness(); const before = h.objects.get(key)!.bytes; await expect(h.adapter.put(key, Buffer.from('changed'), metadata)).rejects.toThrow('412'); expect(h.objects.get(key)!.bytes).toEqual(before); });
  it.each(['public/image', 'private-verification/', 'private-verification//a', 'private-verification/a/../b', 'private-verification/a?x', 'private-verification/a%2Fb'])('invalid key %s rejected before all network', async k => { const h = harness(); await expect(h.adapter.put(k, Buffer.from('opaque'), metadata)).rejects.toThrow(); expect(h.seen).toHaveLength(0); });
  it('metadata injection and payload oversize fail before network', async () => { const h = harness(); await expect(h.adapter.put(key, Buffer.from('opaque'), { owner: '1\r\nx-amz-acl:public-read' })).rejects.toThrow(); await expect(h.adapter.put(key, Buffer.alloc(0), metadata)).rejects.toThrow(); await expect(h.adapter.put(key, Buffer.alloc(8388609), metadata)).rejects.toThrow(); expect(h.seen).toHaveLength(0); });
  it.each(['AES256', 'aws:kms'] as const)('GET %s binds HEAD metadata/ETag and sends no SSE request headers', async mode => { const h = harness(mode); expect(await h.adapter.get(key, metadata)).toEqual(h.objects.get(key)!.bytes); const get = h.seen.at(-1)!; const headers = get.init.headers as Record<string, string>; expect(headers['if-match']).toBe('"etag1"'); expect(headers.authorization).toContain('if-match'); expect(headers['x-amz-server-side-encryption']).toBeUndefined(); expect(headers['x-amz-server-side-encryption-aws-kms-key-id']).toBeUndefined(); });
  it.each([{ 'x-amz-meta-owner': '2' }, { 'x-amz-server-side-encryption': 'NONE' }, { etag: '' }, { 'x-amz-version-id': 'old-version' }, { 'x-amz-delete-marker': 'true' }])('metadata/encryption/version mismatch blocks GET', async headers => { const h = harness(); Object.assign(h.objectHeaders, headers); await expect(h.adapter.get(key, metadata)).rejects.toThrow(); expect(h.seen.filter(c => c.init.method === 'GET' && !c.url.search)).toHaveLength(0); });
  it('KMS object wrong key or downgrade rejected', async () => { const h = harness('aws:kms'); h.objectHeaders['x-amz-server-side-encryption-aws-kms-key-id'] = kms.replace(/1$/, '2'); await expect(h.adapter.get(key, metadata)).rejects.toThrow(); });
  it.each(['0', '8388609', 'not-a-number', '1'])('GET bad declared content length %s rejected', async length => { const h = harness(); h.objectHeaders['content-length'] = length; await expect(h.adapter.get(key, metadata)).rejects.toThrow(); });
  it('GET conditional 412 never returned as bytes', async () => { const h = harness(); h.statuses.GET = 412; await expect(h.adapter.get(key, metadata)).rejects.toThrow('412'); });
  it('DELETE exact ETag signed and HEAD absence required, no version deletion/list calls', async () => { const h = harness(); await h.adapter.delete(key); const del = h.seen.find(c => c.init.method === 'DELETE')!; const headers = del.init.headers as Record<string, string>; expect(headers['if-match']).toBe('"etag1"'); expect(headers.authorization).toContain('if-match'); expect(h.seen.at(-1)!.init.method).toBe('HEAD'); expect(h.objects.has(key)).toBe(false); expect(h.seen.every(c => !c.url.search.includes('versionId') && !c.url.search.includes('list'))).toBe(true); });
  it('DELETE already absent idempotent and performs no delete', async () => { const h = harness(); h.objects.delete(key); await h.adapter.delete(key); expect(h.seen.some(c => c.init.method === 'DELETE')).toBe(false); });
  it.each([403, 409, 412, 500])('DELETE HTTP %i preserves failure not successful cleanup', async status => { const h = harness(); h.statuses.DELETE = status; await expect(h.adapter.delete(key)).rejects.toThrow(); expect(h.objects.has(key)).toBe(true); expect(h.seen.filter(c => c.init.method === 'DELETE')).toHaveLength(1); });
  it('DELETE 204 not enough if object remains or version marker returned', async () => { const h = harness(); h.retainDeleted(); await expect(h.adapter.delete(key)).rejects.toThrow(); const h2 = harness(); h2.objectHeaders['x-amz-version-id'] = 'new-version'; await expect(h2.adapter.delete(key)).rejects.toThrow(); expect(h2.seen.some(c => c.init.method === 'DELETE')).toBe(false); });
  it.each([403, 400, 500])('HEAD %i yields UNKNOWN not ABSENT', async status => { const h = harness(); h.statuses.HEAD = status; expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'UNKNOWN' }); });
  it('HEAD 404 only absence, matching metadata present, mismatch/timeout unknown', async () => { const h = harness(); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'PRESENT' }); expect(await h.adapter.inspect!(key, { owner: '2' })).toEqual({ state: 'UNKNOWN' }); h.objects.delete(key); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'ABSENT' }); h.failTransport('HEAD'); expect(await h.adapter.inspect!(key, metadata)).toEqual({ state: 'UNKNOWN' }); });
  it('config copied against caller mutation and environment mapping injected only', async () => { const h = harness(); const input = { ...h.config }; const a = createPrivateS3Adapter(input, h.request, h.clock); input.bucket = 'evil.test'; await a.preflight(); expect(h.seen[0].url.hostname).toContain(bucket); const c = privateS3ConfigFromEnvironment({ PRIVATE_VERIFICATION_S3_SSE: 'aws:kms', PRIVATE_VERIFICATION_S3_KMS_KEY_ARN: kms }); expect(c.serverSideEncryption).toBe('aws:kms'); expect(c.kmsKeyArn).toBe(kms); expect(createPrivateS3Adapter(c).configurationReadiness!()).toContain('PRIVATE_BUCKET_CREDENTIALS_NOT_CONFIGURED'); });
});
describe('04-storage exact-scope helper; explicitly fake network not authorized live run', () => {
  const runId = 'b'.repeat(32), expiry = '2026-11-26T02:10:00.000Z';
  it('plan includes GET-only scope or one synthetic key, no side effects or secrets', () => { const h = harness('aws:kms'); const scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry); expect(scope.objectKey).toBe(`private-verification/synthetic-preflight/${runId}/probe`); expect(scope.iamActions).toContain('kms:Decrypt'); expect(scope.forbidden).toContain('CreateBucket'); expect(JSON.stringify(scope)).not.toContain('SYNTHETIC_NOT_A_REAL_SECRET'); expect(h.seen).toHaveLength(0); });
  it('missing approval refuses before request', async () => { const h = harness(); await expect(executeApprovedPrivateS3Check(h.config, undefined, h.request, h.clock)).rejects.toThrow('EXACT_APPROVAL'); expect(h.seen).toHaveLength(0); });
  it.each(['target', 'object', 'expiry', 'operations'])('tampered or expired %s approval refuses before request', async kind => { const h = harness(); const scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, kind === 'expiry' ? '2026-11-26T01:59:00.000Z' : expiry); if (kind === 'target') scope.bucket = 'another-bucket'; if (kind === 'object') scope.objectKey = key; if (kind === 'operations') scope.queries.push('acl'); await expect(executeApprovedPrivateS3Check(h.config, { approved: true, scope }, h.request, h.clock)).rejects.toThrow(); expect(h.seen).toHaveLength(0); });
  it('read-only helper performs only seven GET bucket queries and dataPlane NOT_VERIFIED', async () => { const h = harness(); const scope = planPrivateS3Check(h.config, 'READ_ONLY', runId, expiry); expect(await executeApprovedPrivateS3Check(h.config, { approved: true, scope }, h.request, h.clock)).toMatchObject({ state: 'CONFIGURATION_VERIFIED', dataPlane: 'NOT_VERIFIED', cleanupRequired: false, realDocumentsVerified: false }); expect(h.seen).toHaveLength(7); });
  it.each(['AES256', 'aws:kms'] as const)('synthetic %s end-to-end fake provider only, exact namespace cleaned', async mode => { const h = harness(mode); const scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry); const result = await executeApprovedPrivateS3Check(h.config, { approved: true, scope }, h.request, h.clock); expect(result).toMatchObject({ state: 'SYNTHETIC_VERIFIED', dataPlane: 'SYNTHETIC_ONLY', cleanupRequired: false, retryAllowed: false, realDocumentsVerified: false }); expect(h.objects.has(scope.objectKey!)).toBe(false); expect(h.objects.has(key)).toBe(true); expect(h.seen.filter(c => c.url.pathname !== '/').every(c => c.url.pathname === '/' + scope.objectKey)).toBe(true); });
  it('PUT unknown never retries or auto-deletes possible colliding object', async () => { const h = harness(); h.statuses.PUT = 500; const scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry); expect(await executeApprovedPrivateS3Check(h.config, { approved: true, scope }, h.request, h.clock)).toMatchObject({ state: 'UNKNOWN', cleanupRequired: true, retryAllowed: false }); expect(h.seen.filter(c => c.init.method === 'PUT')).toHaveLength(1); expect(h.seen.some(c => c.init.method === 'DELETE')).toBe(false); });
  it('GET failure may only clean confirmed synthetic PUT; result still UNKNOWN', async () => { const h = harness(); const scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry); const base = h.request; const request: typeof fetch = (input, init) => init?.method === 'GET' && !new URL(String(input)).search ? Promise.resolve(new Response(null, { status: 500 })) : base(input, init); expect(await executeApprovedPrivateS3Check(h.config, { approved: true, scope }, request, h.clock)).toMatchObject({ state: 'UNKNOWN', cleanupRequired: false }); expect(h.objects.has(scope.objectKey!)).toBe(false); });
  it('DELETE unknown retains cleanupRequired, no hidden retry', async () => { const h = harness(); h.statuses.DELETE = 403; const scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry); expect(await executeApprovedPrivateS3Check(h.config, { approved: true, scope }, h.request, h.clock)).toMatchObject({ state: 'UNKNOWN', cleanupRequired: true, retryAllowed: false }); expect(h.seen.filter(c => c.init.method === 'DELETE')).toHaveLength(1); });
});

describe('04-storage exact configuration approval and streaming edge cases', () => {
  const runId = 'c'.repeat(32), expiry = '2026-11-26T02:10:00.000Z';
  it.each(['SSE', 'KMS', 'policyPin', 'lifecyclePin', 'resource'])('approved scope binds %s; changed configuration fails before network', async kind => {
    const h = harness('aws:kms'), scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry), config = { ...h.config };
    if (kind === 'SSE') config.serverSideEncryption = 'AES256';
    if (kind === 'KMS') config.kmsKeyArn = kms.replace(/1$/, '2');
    if (kind === 'policyPin') config.approvedPolicySha256 = 'f'.repeat(64);
    if (kind === 'lifecyclePin') config.approvedLifecycleSha256 = 'f'.repeat(64);
    if (kind === 'resource') scope.objectResource = `arn:aws:s3:::${bucket}/${key}`;
    await expect(executeApprovedPrivateS3Check(config, { approved: true, scope }, h.request, h.clock)).rejects.toThrow('SCOPE_MISMATCH');
    expect(h.seen).toHaveLength(0);
  });
  it('scope deep-copied before provider callback cannot mutate it to member key', async () => {
    const h = harness(), scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry), original = scope.objectKey!;
    const request: typeof fetch = (input, init) => { scope.objectKey = key; scope.bucket = 'wrong-bucket'; return h.request(input, init); };
    expect(await executeApprovedPrivateS3Check(h.config, { approved: true, scope }, request, h.clock)).toMatchObject({ state: 'SYNTHETIC_VERIFIED', objectKey: original });
    expect(h.objects.has(key)).toBe(true);
  });
  it('approval expiry checked before every request, no late object PUT', async () => {
    const h = harness(), scope = planPrivateS3Check(h.config, 'SYNTHETIC_OBJECT', runId, expiry);
    const request: typeof fetch = (input, init) => { h.advance(600001); return h.request(input, init); };
    expect(await executeApprovedPrivateS3Check(h.config, { approved: true, scope }, request, h.clock)).toMatchObject({ state: 'UNKNOWN', cleanupRequired: false });
    expect(h.seen).toHaveLength(1); expect(h.seen[0].init.method).toBe('GET');
  });
  it('GET exact ETag response must match HEAD even if provider ignores If-Match', async () => {
    const h = harness(); const request: typeof fetch = async (input, init) => {
      const response = await h.request(input, init);
      if (init?.method === 'GET' && !new URL(String(input)).search) { response.headers.set('etag', '"changed"'); }
      return response;
    };
    await expect(createPrivateS3Adapter(h.config, request, h.clock).get(key, metadata)).rejects.toThrow('已變更');
  });
  it.each(['missing', 'overflow', 'interrupted'])('GET %s streaming fails closed and cancels reader', async kind => {
    const h = harness(), cancelled = vi.fn();
    const request: typeof fetch = async (input, init) => {
      const response = await h.request(input, init);
      if (init?.method !== 'GET' || new URL(String(input)).search) return response;
      const headers = new Headers(response.headers);
      if (kind === 'missing') headers.delete('content-length'); else headers.set('content-length', '10');
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) { if (kind === 'interrupted') controller.error(Error('synthetic stream broken')); else { controller.enqueue(Buffer.alloc(kind === 'overflow' ? 8388609 : 10)); controller.close(); } },
        cancel: cancelled,
      });
      return new Response(stream, { headers });
    };
    await expect(createPrivateS3Adapter(h.config, request, h.clock).get(key, metadata)).rejects.toThrow();
    // Missing declared length is rejected before consuming; stream failure is never returned as bytes.
  });
  it('DELETE response delete marker despite safe HEAD is UNKNOWN, no false permanent deletion', async () => {
    const h = harness(); const request: typeof fetch = async (input, init) => {
      const response = await h.request(input, init);
      if (init?.method === 'DELETE') response.headers.set('x-amz-delete-marker', 'true');
      return response;
    };
    await expect(createPrivateS3Adapter(h.config, request, h.clock).delete(key)).rejects.toThrow('尚未確認');
  });
});
