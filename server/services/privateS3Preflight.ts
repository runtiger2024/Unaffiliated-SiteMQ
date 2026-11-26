import { createPrivateS3Adapter, type PrivateS3Config } from './privateS3Adapter';
import { PRIVATE_S3_READ_CHECKS } from './privateS3Policy';

export interface PrivateS3CheckScope {
  mode: 'READ_ONLY' | 'SYNTHETIC_OBJECT';
  bucket: string; region: string; expectedBucketOwner: string;
  serverSideEncryption: 'AES256' | 'aws:kms'; kmsKeyArn: string | null;
  approvedPolicySha256: string; approvedLifecycleSha256: string;
  expiresAt: string; runId: string;
  queries: string[]; iamActions: string[];
  bucketResource: string; objectResource: string | null; kmsResource: string | null;
  objectKey: string | null; objectOperations: string[];
  forbidden: string[];
}
const forbidden = ['CreateBucket', 'PutBucketPolicy', 'PutBucketLifecycleConfiguration', 'PutPublicAccessBlock', 'PutBucketEncryption', 'PutBucketVersioning', 'PutBucketOwnershipControls', 'DeleteBucket', 'DeleteObjectVersion', 'ListObjects', 'real-member-objects', 'public-storage-fallback'];
const reject = (code: string): never => { throw new Error(code); };
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
/** Builds exact scope only. No environment reads, fetch, secret output or resource creation. */
export function planPrivateS3Check(config: Pick<PrivateS3Config, 'bucket' | 'region' | 'expectedBucketOwner' | 'serverSideEncryption' | 'kmsKeyArn' | 'approvedPolicySha256' | 'approvedLifecycleSha256'>, mode: PrivateS3CheckScope['mode'], runId: string, expiresAt: string): PrivateS3CheckScope {
  if (!['READ_ONLY', 'SYNTHETIC_OBJECT'].includes(mode) || !/^[a-f0-9]{32}$/.test(runId) || !validDate(expiresAt)) reject('PRIVATE_S3_SCOPE_INVALID');
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(config.bucket ?? '') || !/^[a-z]{2}-[a-z]+-[1-9]$/.test(config.region ?? '') || !/^[0-9]{12}$/.test(config.expectedBucketOwner ?? '')) reject('PRIVATE_S3_TARGET_NOT_CONFIRMED');
  if (config.serverSideEncryption === 'aws:kms' && !config.kmsKeyArn) reject('PRIVATE_S3_KMS_KEY_NOT_CONFIRMED');
  if (!/^[a-f0-9]{64}$/.test(config.approvedPolicySha256 ?? '') || !/^[a-f0-9]{64}$/.test(config.approvedLifecycleSha256 ?? '')) reject('PRIVATE_S3_APPROVED_CONFIGURATION_PINS_REQUIRED');
  const objectKey = mode === 'SYNTHETIC_OBJECT' ? `private-verification/synthetic-preflight/${runId}/probe` : null;
  return {
    mode, bucket: config.bucket!, region: config.region!, expectedBucketOwner: config.expectedBucketOwner!, expiresAt, runId,
    serverSideEncryption: config.serverSideEncryption ?? 'AES256', kmsKeyArn: config.kmsKeyArn ?? null,
    approvedPolicySha256: config.approvedPolicySha256!, approvedLifecycleSha256: config.approvedLifecycleSha256!,
    queries: PRIVATE_S3_READ_CHECKS.map(([q]) => q),
    iamActions: [...PRIVATE_S3_READ_CHECKS.map(([, action]) => action), ...(mode === 'SYNTHETIC_OBJECT' ? ['s3:PutObject', 's3:GetObject', 's3:DeleteObject', 's3:ListBucket', ...(config.serverSideEncryption === 'aws:kms' ? ['kms:GenerateDataKey', 'kms:Decrypt'] : [])] : [])],
    bucketResource: `arn:aws:s3:::${config.bucket}`, objectResource: objectKey ? `arn:aws:s3:::${config.bucket}/${objectKey}` : null,
    kmsResource: mode === 'SYNTHETIC_OBJECT' && config.serverSideEncryption === 'aws:kms' ? config.kmsKeyArn! : null,
    objectKey,
    objectOperations: mode === 'SYNTHETIC_OBJECT' ? ['PUT_CREATE_ONLY', 'HEAD_METADATA', 'GET_IF_MATCH', 'DELETE_IF_MATCH', 'HEAD_ABSENT'] : [],
    forbidden: [...forbidden],
  };
}
export interface PrivateS3ExecutionApproval { approved: true; scope: PrivateS3CheckScope; }
export interface PrivateS3CheckResult {
  state: 'CONFIGURATION_VERIFIED' | 'SYNTHETIC_VERIFIED' | 'UNKNOWN';
  dataPlane: 'NOT_VERIFIED' | 'SYNTHETIC_ONLY';
  phases: string[]; objectKey: string | null; cleanupRequired: boolean; retryAllowed: false;
  realDocumentsVerified: false;
}
/** Explicit, separately authorized invocation only; never called by bootstrap. Request must be injected. */
export async function executeApprovedPrivateS3Check(config: PrivateS3Config, approval: PrivateS3ExecutionApproval | undefined, request: typeof fetch, clock: () => Date = () => new Date()): Promise<PrivateS3CheckResult> {
  if (!approval || approval.approved !== true || !approval.scope) reject('PRIVATE_S3_EXACT_APPROVAL_REQUIRED');
  config = { ...config };
  const scope: PrivateS3CheckScope = JSON.parse(JSON.stringify(approval!.scope));
  const expected = planPrivateS3Check(config, scope.mode, scope.runId, scope.expiresAt);
  if (JSON.stringify(scope) !== JSON.stringify(expected)) reject('PRIVATE_S3_APPROVAL_SCOPE_MISMATCH');
  const at = clock().getTime(), expiry = Date.parse(scope.expiresAt);
  if (!Number.isFinite(at) || expiry <= at || expiry > at + 15 * 60 * 1000) reject('PRIVATE_S3_APPROVAL_EXPIRED_OR_TOO_LONG');
  const checkedRequest: typeof fetch = async (input, init) => {
    if (!Number.isFinite(clock().getTime()) || clock().getTime() >= expiry) reject('PRIVATE_S3_APPROVAL_EXPIRED');
    const url = new URL(String(input));
    if (url.origin !== `https://${scope.bucket}.s3.${scope.region}.amazonaws.com` || url.username || url.password || url.hash) reject('PRIVATE_S3_REQUEST_OUT_OF_SCOPE');
    const method = init?.method;
    const query = Array.from(url.searchParams.keys());
    const bucketRead = method === 'GET' && url.pathname === '/' && query.length === 1 && scope.queries.includes(query[0]) && url.searchParams.get(query[0]) === '';
    const objectProbe = scope.mode === 'SYNTHETIC_OBJECT' && url.pathname === '/' + scope.objectKey && !url.search && ['PUT', 'GET', 'HEAD', 'DELETE'].includes(method ?? '');
    if (!bucketRead && !objectProbe) reject('PRIVATE_S3_REQUEST_OUT_OF_SCOPE');
    return request(input, init);
  };
  const adapter = createPrivateS3Adapter(config, checkedRequest, clock), phases: string[] = [];
  const result = (state: PrivateS3CheckResult['state'], cleanupRequired: boolean): PrivateS3CheckResult => ({ state, dataPlane: state === 'SYNTHETIC_VERIFIED' ? 'SYNTHETIC_ONLY' : 'NOT_VERIFIED', phases, objectKey: scope.objectKey, cleanupRequired, retryAllowed: false, realDocumentsVerified: false });
  try { await adapter.preflight(); phases.push('CONFIGURATION_VERIFIED'); } catch { phases.push('CONFIGURATION_UNKNOWN'); return result('UNKNOWN', false); }
  if (scope.mode === 'READ_ONLY') return result('CONFIGURATION_VERIFIED', false);
  const metadata = { purpose: 'SYNTHETIC_PREFLIGHT', run: scope.runId };
  // Fixed, non-personal opaque bytes only. This checks S3/SSE, not application AES or member consent.
  const bytes = Buffer.from(`SYNTHETIC_PRIVATE_S3_PREFLIGHT_NOT_A_MEMBER_DOCUMENT:${scope.runId}`);
  try { await adapter.put(scope.objectKey!, bytes, metadata); phases.push('PUT_CONFIRMED'); }
  catch { phases.push('PUT_UNKNOWN_NO_RETRY'); return result('UNKNOWN', true); }
  let readVerified = false;
  try { const read = await adapter.get(scope.objectKey!, metadata); if (!read.equals(bytes)) reject('PRIVATE_S3_SYNTHETIC_BYTES_MISMATCH'); readVerified = true; phases.push('GET_CONFIRMED'); }
  catch { phases.push('GET_UNKNOWN'); }
  try { await adapter.delete(scope.objectKey!); phases.push('DELETE_AND_ABSENCE_CONFIRMED'); }
  catch { phases.push('DELETE_UNKNOWN_NO_RETRY'); return result('UNKNOWN', true); }
  return result(readVerified ? 'SYNTHETIC_VERIFIED' : 'UNKNOWN', false);
}
