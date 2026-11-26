import { createHash } from 'node:crypto';

export type PrivateSse = 'AES256' | 'aws:kms';
export interface PrivateS3PolicyExpectation {
  bucket: string;
  serverSideEncryption: PrivateSse;
  kmsKeyArn?: string;
  approvedPolicySha256: string;
  approvedLifecycleSha256: string;
}
export interface XmlNode { name: string; text: string; children: XmlNode[]; }
export const digestPrivateConfiguration = (text: string) => createHash('sha256').update(text).digest('hex');
const fail = (code: string): never => { throw new Error(code); };
/** Small, bounded structural parser for AWS configuration XML. Never expands entities. */
export function parsePrivateS3Xml(xml: string, root: string): XmlNode {
  if (Buffer.byteLength(xml) > 65536 || /<!|&|\u0000/.test(xml)) fail('PRIVATE_S3_XML_UNSAFE');
  const input = xml.replace(/^\s*<\?xml\s[^?]*\?>/, '').trim();
  const tokens = input.match(/<[^>]*>|[^<]+/g) ?? [];
  if (tokens.join('') !== input) fail('PRIVATE_S3_XML_MALFORMED');
  const stack: XmlNode[] = [], roots: XmlNode[] = [];
  for (const token of tokens) {
    if (!token.startsWith('<')) {
      if (!stack.length && token.trim()) fail('PRIVATE_S3_XML_MALFORMED');
      if (stack.length) stack.at(-1)!.text += token;
      continue;
    }
    const close = token.match(/^<\/([A-Za-z][A-Za-z0-9]*)\s*>$/);
    if (close) { if (stack.pop()?.name !== close[1]) fail('PRIVATE_S3_XML_MALFORMED'); continue; }
    const open = token.match(/^<([A-Za-z][A-Za-z0-9]*)(?:\s+xmlns="https?:\/\/s3.amazonaws.com\/doc\/2006-03-01\/")?\s*(\/?)>$/);
    if (!open || stack.length > 16) fail('PRIVATE_S3_XML_MALFORMED');
    const node: XmlNode = { name: open![1], text: '', children: [] };
    if (stack.length) stack.at(-1)!.children.push(node); else roots.push(node);
    if (!open![2]) stack.push(node);
  }
  if (stack.length || roots.length !== 1 || roots[0].name !== root) fail('PRIVATE_S3_XML_ROOT_UNKNOWN');
  return roots[0];
}
export function xmlChild(node: XmlNode, name: string, required = true): XmlNode | undefined {
  const matches = node.children.filter(c => c.name === name);
  if (matches.length > 1 || (required && matches.length !== 1)) fail('PRIVATE_S3_XML_DUPLICATE_OR_MISSING');
  return matches[0];
}
export function xmlValue(node: XmlNode, name: string, required = true): string | undefined {
  const child = xmlChild(node, name, required);
  if (child?.children.length) fail('PRIVATE_S3_XML_VALUE_INVALID');
  return child?.text.trim();
}
export function verifyPrivateS3Configuration(query: string, text: string, expected: PrivateS3PolicyExpectation): void {
  if (query === 'publicAccessBlock') {
    const root = parsePrivateS3Xml(text, 'PublicAccessBlockConfiguration');
    if (['BlockPublicAcls', 'IgnorePublicAcls', 'BlockPublicPolicy', 'RestrictPublicBuckets'].some(n => xmlValue(root, n) !== 'true')) fail('PRIVATE_S3_PUBLIC_ACCESS_BLOCK_INCOMPLETE');
  } else if (query === 'encryption') {
    const root = parsePrivateS3Xml(text, 'ServerSideEncryptionConfiguration');
    if (root.children.length !== 1) fail('PRIVATE_S3_ENCRYPTION_RULE_UNKNOWN');
    const rule = xmlChild(root, 'Rule')!, defaults = xmlChild(rule, 'ApplyServerSideEncryptionByDefault')!;
    if (xmlValue(defaults, 'SSEAlgorithm') !== expected.serverSideEncryption) fail('PRIVATE_S3_SSE_MODE_MISMATCH');
    const key = xmlValue(defaults, 'KMSMasterKeyID', false);
    if (expected.serverSideEncryption === 'aws:kms' && key !== expected.kmsKeyArn) fail('PRIVATE_S3_KMS_KEY_MISMATCH');
    if (expected.serverSideEncryption === 'AES256' && key !== undefined) fail('PRIVATE_S3_SSE_MODE_MISMATCH');
  } else if (query === 'policyStatus') {
    if (xmlValue(parsePrivateS3Xml(text, 'PolicyStatus'), 'IsPublic')?.toLowerCase() !== 'false') fail('PRIVATE_S3_POLICY_PUBLIC_OR_UNKNOWN');
  } else if (query === 'ownershipControls') {
    const root = parsePrivateS3Xml(text, 'OwnershipControls');
    if (root.children.length !== 1 || xmlValue(xmlChild(root, 'Rule')!, 'ObjectOwnership') !== 'BucketOwnerEnforced') fail('PRIVATE_S3_ACL_NOT_DISABLED');
  } else if (query === 'versioning') {
    const root = parsePrivateS3Xml(text, 'VersioningConfiguration');
    if (root.children.length || root.text.trim()) fail('PRIVATE_S3_VERSIONING_NOT_NEVER_ENABLED');
  } else if (query === 'lifecycle') {
    if (digestPrivateConfiguration(text) !== expected.approvedLifecycleSha256) fail('PRIVATE_S3_LIFECYCLE_PIN_MISMATCH');
    const root = parsePrivateS3Xml(text, 'LifecycleConfiguration');
    if (!root.children.length || root.children.some(n => n.name !== 'Rule')) fail('PRIVATE_S3_LIFECYCLE_UNKNOWN');
    for (const rule of root.children) {
      const status = xmlValue(rule, 'Status');
      if (!['Enabled', 'Disabled'].includes(status ?? '')) fail('PRIVATE_S3_LIFECYCLE_UNKNOWN');
      if (status !== 'Enabled') continue;
      // Retention belongs to audited application cleanup, not bucket-wide age deletion.
      if (rule.children.some(n => ['Expiration', 'Transition', 'NoncurrentVersionExpiration', 'NoncurrentVersionTransition'].includes(n.name))) fail('PRIVATE_S3_LIFECYCLE_RETENTION_CONFLICT');
      const abort = xmlChild(rule, 'AbortIncompleteMultipartUpload');
      const days = xmlValue(abort!, 'DaysAfterInitiation');
      if (!days || !/^[1-9][0-9]*$/.test(days) || Number(days) > 365) fail('PRIVATE_S3_LIFECYCLE_UNKNOWN');
      if (rule.children.some(n => !['ID', 'Status', 'Prefix', 'Filter', 'AbortIncompleteMultipartUpload'].includes(n.name))) fail('PRIVATE_S3_LIFECYCLE_UNKNOWN');
    }
  } else if (query === 'policy') {
    if (digestPrivateConfiguration(text) !== expected.approvedPolicySha256) fail('PRIVATE_S3_POLICY_PIN_MISMATCH');
    let policy: any;
    try { policy = JSON.parse(text); } catch { fail('PRIVATE_S3_POLICY_MALFORMED'); }
    if (policy?.Version !== '2012-10-17' || !Array.isArray(policy.Statement)) fail('PRIVATE_S3_POLICY_UNKNOWN');
    const objectArn = `arn:aws:s3:::${expected.bucket}/*`;
    const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [v];
    const blanketDeny = (s: any) => s?.Effect === 'Deny' && s.Principal === '*' && list(s.Action).includes('s3:*') && list(s.Resource).includes(objectArn) && !s.NotAction && !s.NotResource && !s.NotPrincipal;
    if (!policy.Statement.some((s: any) => blanketDeny(s) && JSON.stringify(s.Condition) === JSON.stringify({ Bool: { 'aws:SecureTransport': 'false' } }))) fail('PRIVATE_S3_POLICY_TLS_DENY_MISSING');
    // Pin approves remaining statements; local validation never claims effective IAM evaluation.
    if (expected.serverSideEncryption === 'aws:kms') {
      const deniesHeader = (name: string, value: string) => policy.Statement.some((s: any) => s?.Effect === 'Deny' && s.Principal === '*' && list(s.Action).includes('s3:PutObject') && list(s.Resource).includes(objectArn) && !s.NotAction && !s.NotResource && !s.NotPrincipal && JSON.stringify(s.Condition) === JSON.stringify({ StringNotEquals: { [name]: value } }));
      if (!deniesHeader('s3:x-amz-server-side-encryption', 'aws:kms') || !deniesHeader('s3:x-amz-server-side-encryption-aws-kms-key-id', expected.kmsKeyArn!)) fail('PRIVATE_S3_POLICY_KMS_ONLY_DENY_MISSING');
    }
  } else fail('PRIVATE_S3_PREFLIGHT_QUERY_FORBIDDEN');
}

export const PRIVATE_S3_READ_CHECKS = [
  ['publicAccessBlock', 's3:GetBucketPublicAccessBlock'],
  ['encryption', 's3:GetEncryptionConfiguration'],
  ['policyStatus', 's3:GetBucketPolicyStatus'],
  ['ownershipControls', 's3:GetBucketOwnershipControls'],
  ['versioning', 's3:GetBucketVersioning'],
  ['policy', 's3:GetBucketPolicy'],
  ['lifecycle', 's3:GetLifecycleConfiguration'],
] as const;
