import { createHash, createHmac } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import type { PrivateObjectAdapter } from './privateVerificationObjects';
import { PRIVATE_S3_READ_CHECKS, verifyPrivateS3Configuration, type PrivateSse } from './privateS3Policy';

export interface PrivateS3Config {
  bucket?: string; region?: string; accessKeyId?: string; secretAccessKey?: string; sessionToken?: string;
  lifecycleApproved?: boolean; accessPolicyApproved?: boolean;
  expectedBucketOwner?: string; serverSideEncryption?: PrivateSse; kmsKeyArn?: string;
  approvedPolicySha256?: string; approvedLifecycleSha256?: string;
}
export interface PrivateS3Adapter extends PrivateObjectAdapter {
  /** Only GET bucket configuration; does not imply data-plane/IAM/KMS verification. */
  preflight(): Promise<{ state: 'CONFIGURATION_VERIFIED'; checks: string[]; dataPlane: 'NOT_VERIFIED' }>;
}
const unavailable = (message: string): never => { throw new TRPCError({ code: 'PRECONDITION_FAILED', message }); };
const hash = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const hmac = (key: string | Buffer, v: string) => createHmac('sha256', key).update(v).digest();
const encode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const MAX_BYTES = 8 * 1024 * 1024;
export function validatePrivateS3Key(key: string): void {
  if (key.length > 512 || !/^private-verification\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(key)) unavailable('私密文件位置不合法');
}
function validateMetadata(metadata: Record<string, string>): void {
  const entries = Object.entries(metadata);
  if (entries.length > 20 || entries.reduce((size, [k, v]) => size + Buffer.byteLength(k + v), 0) > 2048 || entries.some(([k, v]) => !/^[a-z0-9-]{1,64}$/.test(k) || !/^[A-Za-z0-9_/-]{1,256}$/.test(v))) unavailable('私密文件資訊不合法');
}
/** No environment reads, constructor request, SDK dependency or public-provider fallback. */
export function createPrivateS3Adapter(input: PrivateS3Config, request: typeof fetch = globalThis.fetch, clock: () => Date = () => new Date()): PrivateS3Adapter {
  const config = Object.freeze({ ...input });
  const mode = config.serverSideEncryption ?? 'AES256';
  let verifiedAt = Number.NaN, verifiedUntil = Number.NaN;
  const configurationReadiness = (): string[] => [
    ...(!config.bucket || !config.region || !config.accessKeyId || !config.secretAccessKey ? ['PRIVATE_BUCKET_CREDENTIALS_NOT_CONFIGURED'] : []),
    ...(config.bucket && (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(config.bucket) || /^(xn--|sthree-|amzn-s3-demo-)|(-s3alias|--ol-s3|\.mrap|--x-s3|--table-s3)$/.test(config.bucket)) ? ['PRIVATE_BUCKET_ENDPOINT_INVALID'] : []),
    ...(config.region && !/^[a-z]{2}-[a-z]+-[1-9]$/.test(config.region) ? ['PRIVATE_BUCKET_REGION_INVALID'] : []),
    ...(config.accessKeyId && !/^[A-Za-z0-9_]{3,128}$/.test(config.accessKeyId) || config.secretAccessKey && !/^[A-Za-z0-9_+/=-]{3,256}$/.test(config.secretAccessKey) || config.sessionToken && !/^[A-Za-z0-9_+/=-]{1,4096}$/.test(config.sessionToken) ? ['PRIVATE_BUCKET_CREDENTIAL_FORMAT_INVALID'] : []),
    ...(config.lifecycleApproved !== true ? ['PRIVATE_LIFECYCLE_NOT_APPROVED'] : []),
    ...(config.accessPolicyApproved !== true ? ['PRIVATE_ACCESS_POLICY_NOT_APPROVED'] : []),
    ...(!/^[0-9]{12}$/.test(config.expectedBucketOwner ?? '') ? ['PRIVATE_BUCKET_OWNER_NOT_CONFIGURED'] : []),
    ...(!/^[a-f0-9]{64}$/.test(config.approvedPolicySha256 ?? '') ? ['PRIVATE_POLICY_PIN_NOT_CONFIGURED'] : []),
    ...(!/^[a-f0-9]{64}$/.test(config.approvedLifecycleSha256 ?? '') ? ['PRIVATE_LIFECYCLE_PIN_NOT_CONFIGURED'] : []),
    ...(!['AES256', 'aws:kms'].includes(mode) || mode === 'AES256' && config.kmsKeyArn !== undefined || mode === 'aws:kms' && !new RegExp(`^arn:aws:kms:${config.region}:[0-9]{12}:key/[a-f0-9-]{36}$`).test(config.kmsKeyArn ?? '') ? ['PRIVATE_SSE_CONFIGURATION_INVALID'] : []),
  ];
  const readiness = () => { const at = clock().getTime(); return [...configurationReadiness(), ...(!Number.isFinite(at) || at < verifiedAt || !(at < verifiedUntil) ? ['PRIVATE_BUCKET_POLICY_NOT_VERIFIED'] : [])]; };
  const configured = () => { const blockers = configurationReadiness(); if (blockers.length) unavailable(blockers.join(',')); };
  async function call(method: 'GET' | 'HEAD' | 'PUT' | 'DELETE', key = '', query = '', payload?: Uint8Array, extra: Record<string, string> = {}, allowAbsent = false): Promise<Response> {
    configured(); if (key) validatePrivateS3Key(key);
    if (!key && !PRIVATE_S3_READ_CHECKS.some(([q]) => q === query)) unavailable('私密儲存前檢範圍不合法');
    const now = clock(); if (!Number.isFinite(now.getTime())) unavailable('私密儲存核對時間無效');
    const url = new URL(`https://${config.bucket}.s3.${config.region}.amazonaws.com/`);
    url.pathname = key ? '/' + key.split('/').map(encode).join('/') : '/';
    const canonicalQuery = query ? `${encode(query)}=` : ''; url.search = canonicalQuery;
    const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, ''), date = timestamp.slice(0, 8), bodyHash = hash(payload ?? Buffer.alloc(0));
    const headers: Record<string, string> = { host: url.host, 'x-amz-date': timestamp, 'x-amz-content-sha256': bodyHash, 'x-amz-expected-bucket-owner': config.expectedBucketOwner!, ...extra };
    if (config.sessionToken) headers['x-amz-security-token'] = config.sessionToken;
    const signed = Object.keys(headers).sort(), canonicalHeaders = signed.map(k => `${k}:${headers[k].trim().replace(/\s+/g, ' ')}\n`).join('');
    const canonical = [method, url.pathname, canonicalQuery, canonicalHeaders, signed.join(';'), bodyHash].join('\n');
    const scope = `${date}/${config.region}/s3/aws4_request`, stringToSign = `AWS4-HMAC-SHA256\n${timestamp}\n${scope}\n${hash(canonical)}`;
    const signing = hmac(hmac(hmac(hmac(`AWS4${config.secretAccessKey}`, date), config.region!), 's3'), 'aws4_request');
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signed.join(';')}, Signature=${createHmac('sha256', signing).update(stringToSign).digest('hex')}`;
    let response: Response;
    try { response = await request(url, { method, headers, body: payload ? new Uint8Array(payload) as BodyInit : undefined, redirect: 'error', signal: AbortSignal.timeout(15000) }); }
    catch { unavailable('私密儲存連線狀態不明，請先重新查詢'); }
    if (response!.redirected || response!.status >= 300 && response!.status < 400) unavailable('私密儲存位置無法確認');
    if (allowAbsent && response!.status === 404) return response!;
    if (!response!.ok) unavailable(`私密儲存操作未確認 HTTP ${response!.status}`);
    return response!;
  }
  async function boundedBody(response: Response, maximum: number, declared: boolean): Promise<Buffer> {
    const rawLength = response.headers.get('content-length');
    if (declared && (!rawLength || !/^[1-9][0-9]*$/.test(rawLength))) unavailable('私密文件大小不明');
    const length = rawLength === null ? null : Number(rawLength);
    if (length !== null && (!Number.isSafeInteger(length) || length < 1 || length > maximum)) unavailable('私密文件大小超出限制');
    const reader = response.body?.getReader(); if (!reader) unavailable('私密文件內容缺失');
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) { const { done, value } = await reader!.read(); if (done) break; size += value.length; if (size > maximum) unavailable('私密文件大小超出限制'); chunks.push(value); }
      if (!size || length !== null && size !== length) unavailable('私密文件長度不符');
      return Buffer.concat(chunks);
    } catch { try { await reader!.cancel(); } catch {} return unavailable('私密文件讀取未確認'); }
    finally { reader!.releaseLock(); }
  }
  const expectation = () => ({ bucket: config.bucket!, serverSideEncryption: mode, kmsKeyArn: config.kmsKeyArn, approvedPolicySha256: config.approvedPolicySha256!, approvedLifecycleSha256: config.approvedLifecycleSha256! });
  const preflight = async () => {
    verifiedAt = verifiedUntil = Number.NaN;
    const checks: string[] = [];
    for (const [query] of PRIVATE_S3_READ_CHECKS) {
      const text = (await boundedBody(await call('GET', '', query), 65536, false)).toString('utf8');
      try { verifyPrivateS3Configuration(query, text, expectation()); } catch (error) { unavailable(error instanceof Error ? error.message : 'PRIVATE_S3_PREFLIGHT_UNKNOWN'); }
      checks.push(query);
    }
    verifiedAt = clock().getTime(); if (!Number.isFinite(verifiedAt)) unavailable('私密儲存核對時間無效');
    verifiedUntil = verifiedAt + 5 * 60 * 1000;
    return { state: 'CONFIGURATION_VERIFIED' as const, checks, dataPlane: 'NOT_VERIFIED' as const };
  };
  function verifyObject(response: Response, metadata: Record<string, string>): string {
    if (response.headers.get('x-amz-server-side-encryption') !== mode || mode === 'aws:kms' && response.headers.get('x-amz-server-side-encryption-aws-kms-key-id') !== config.kmsKeyArn) unavailable('私密文件加密設定不符');
    const version = response.headers.get('x-amz-version-id');
    if (version !== null && version !== 'null' || response.headers.get('x-amz-delete-marker') !== null) unavailable('私密文件版本狀態不明');
    for (const [k, v] of Object.entries(metadata)) if (response.headers.get(`x-amz-meta-${k}`) !== v) unavailable('私密文件資訊不符');
    const etag = response.headers.get('etag');
    if (!etag || !/^"[A-Za-z0-9_-]{1,128}"$/.test(etag)) unavailable('私密文件版本標記不明');
    return etag!;
  }
  return {
    providerName: 'AWS_S3_PRIVATE_AES_GCM', readiness, configurationReadiness, preflight,
    async assertPrivate() { await preflight(); },
    async put(key, payload, metadata) {
      validatePrivateS3Key(key); validateMetadata(metadata);
      if (!payload.byteLength || payload.byteLength > MAX_BYTES) unavailable('私密文件大小超出限制');
      await preflight();
      const headers: Record<string, string> = { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'if-none-match': '*', 'x-amz-server-side-encryption': mode };
      if (mode === 'aws:kms') headers['x-amz-server-side-encryption-aws-kms-key-id'] = config.kmsKeyArn!;
      for (const [k, v] of Object.entries(metadata)) headers[`x-amz-meta-${k}`] = v;
      const response = await call('PUT', key, '', payload, headers);
      verifyObject(response, {});
    },
    async get(key, metadata) {
      validatePrivateS3Key(key); validateMetadata(metadata); await preflight();
      const etag = verifyObject(await call('HEAD', key), metadata);
      const response = await call('GET', key, '', undefined, { 'if-match': etag });
      if (verifyObject(response, metadata) !== etag) unavailable('私密文件已變更');
      return boundedBody(response, MAX_BYTES, true);
    },
    async delete(key) {
      validatePrivateS3Key(key); await preflight();
      const before = await call('HEAD', key, '', undefined, {}, true); if (before.status === 404) return;
      const etag = verifyObject(before, {});
      const deleted = await call('DELETE', key, '', undefined, { 'if-match': etag });
      if (deleted.status !== 204 || deleted.headers.has('x-amz-delete-marker') || deleted.headers.has('x-amz-version-id')) unavailable('私密文件刪除尚未確認');
      const after = await call('HEAD', key, '', undefined, {}, true); if (after.status !== 404) unavailable('私密文件刪除尚未確認');
    },
    async inspect(key, metadata) {
      try { validatePrivateS3Key(key); validateMetadata(metadata); await preflight(); const response = await call('HEAD', key, '', undefined, {}, true); if (response.status === 404) return { state: 'ABSENT' }; verifyObject(response, metadata); return { state: 'PRESENT' }; }
      catch { return { state: 'UNKNOWN' }; }
    },
  };
}
/** Explicit injected environment mapping only. This module never reads process.env. */
export function privateS3ConfigFromEnvironment(env: Record<string, string | undefined>): PrivateS3Config {
  return {
    bucket: env.PRIVATE_VERIFICATION_S3_BUCKET, region: env.PRIVATE_VERIFICATION_S3_REGION,
    accessKeyId: env.PRIVATE_VERIFICATION_S3_ACCESS_KEY_ID, secretAccessKey: env.PRIVATE_VERIFICATION_S3_SECRET_ACCESS_KEY,
    sessionToken: env.PRIVATE_VERIFICATION_S3_SESSION_TOKEN, expectedBucketOwner: env.PRIVATE_VERIFICATION_S3_EXPECTED_BUCKET_OWNER,
    lifecycleApproved: env.PRIVATE_VERIFICATION_LIFECYCLE_APPROVED === 'true', accessPolicyApproved: env.PRIVATE_VERIFICATION_ACCESS_POLICY_APPROVED === 'true',
    serverSideEncryption: (env.PRIVATE_VERIFICATION_S3_SSE ?? 'AES256') as PrivateSse,
    kmsKeyArn: env.PRIVATE_VERIFICATION_S3_KMS_KEY_ARN,
    approvedPolicySha256: env.PRIVATE_VERIFICATION_S3_POLICY_SHA256,
    approvedLifecycleSha256: env.PRIVATE_VERIFICATION_S3_LIFECYCLE_SHA256,
  };
}
