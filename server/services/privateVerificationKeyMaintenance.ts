import { createHash, timingSafeEqual } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import type { PrivateCipher, VersionedPrivacyCrypto } from './privateVerificationKeyring';

const fail = (message = '私密資料輪替前檢未通過'): never => { throw new TRPCError({ code: 'PRECONDITION_FAILED', message }); };
const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const eq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const hash = (v: string) => /^[a-f0-9]{64}$/.test(v);
export interface PrivateCipherSnapshot {
  kind: 'APPLICATION' | 'DOCUMENT' | 'ARTIFACT' | 'CLAIM' | 'IDENTITY_REGISTRY';
  id: string; ownerId: number; revision: number; operationKey: string;
  /** Exact original AAD. Do not derive from untrusted replacement metadata. */
  aad: string;
  state: 'LIVE' | 'DELETED' | 'UNKNOWN';
  cipher: PrivateCipher; plaintextSha256: string; byteLength: number;
  /** DOCUMENT candidate requires same immutable object AND metadata binding. */
  objectBinding?: { key: string; metadataSha256: string };
}
export interface CipherRotationCandidate {
  mode: 'CANDIDATE_ONLY'; applied: false; action: 'REENCRYPT';
  binding: Omit<PrivateCipherSnapshot, 'cipher' | 'state'>;
  expectedCipherSha256: string; replacementCipherSha256: string;
  replacement: PrivateCipher;
}
export function privateCipherDigest(cipher: PrivateCipher): string {
  return digest(JSON.stringify([cipher.format ?? 'LEGACY', cipher.version, cipher.iv, cipher.tag, cipher.data]));
}
function validate(snapshot: PrivateCipherSnapshot) {
  if (!snapshot || !['APPLICATION', 'DOCUMENT', 'ARTIFACT', 'CLAIM', 'IDENTITY_REGISTRY'].includes(snapshot.kind)
    || !/^[A-Za-z0-9][A-Za-z0-9_:/-]{0,191}$/.test(snapshot.id)
    || !Number.isSafeInteger(snapshot.ownerId) || snapshot.ownerId < 1
    || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0
    || !/^[A-Za-z0-9_-]{16,128}$/.test(snapshot.operationKey)
    || typeof snapshot.aad !== 'string' || !snapshot.aad.length || snapshot.aad.length > 4096
    || snapshot.state !== 'LIVE' || !hash(snapshot.plaintextSha256)
    || !Number.isSafeInteger(snapshot.byteLength) || snapshot.byteLength < 0 || snapshot.byteLength > 8 * 1024 * 1024) fail();
  if (snapshot.kind === 'DOCUMENT' && !snapshot.objectBinding) fail();
  if (snapshot.objectBinding && (!/^private-verification\/[A-Za-z0-9/_-]+$/.test(snapshot.objectBinding.key) || !hash(snapshot.objectBinding.metadataSha256))) fail();
}
function checkedPlaintext(snapshot: PrivateCipherSnapshot, crypto: VersionedPrivacyCrypto): Buffer {
  validate(snapshot);
  const bytes = crypto.decrypt(snapshot.cipher, snapshot.aad);
  if (bytes.length !== snapshot.byteLength || !eq(digest(bytes), snapshot.plaintextSha256)) { bytes.fill(0); fail('私密資料完整性前檢未通過'); }
  return bytes;
}
function binding(snapshot: PrivateCipherSnapshot): CipherRotationCandidate['binding'] {
  const { cipher: _cipher, state: _state, ...rest } = snapshot;
  return { ...rest, ...(rest.objectBinding ? { objectBinding: { ...rest.objectBinding } } : {}) };
}
/** No adapter/transaction callback and no IO: preparing never overwrites, deletes or advances revision. */
export function preparePrivateCipherRotation(snapshot: PrivateCipherSnapshot, crypto: VersionedPrivacyCrypto): CipherRotationCandidate {
  const bytes = checkedPlaintext(snapshot, crypto);
  try {
    const replacement = crypto.encrypt(bytes, snapshot.aad);
    if (replacement.format !== 'GCM2') fail('私密輪替候選格式未選擇');
    const verified = crypto.decrypt(replacement, snapshot.aad);
    try { if (!verified.equals(bytes)) fail(); } finally { verified.fill(0); }
    return {
      mode: 'CANDIDATE_ONLY', applied: false, action: 'REENCRYPT', binding: binding(snapshot),
      expectedCipherSha256: privateCipherDigest(snapshot.cipher), replacementCipherSha256: privateCipherDigest(replacement), replacement,
    };
  } finally { bytes.fill(0); }
}
/** To be called INSIDE an explicitly authorised transaction after locking the original record.
 * Produces a guard, not an UPDATE. A separate object cannot be atomically replaced with a DB record:
 * DOCUMENT plans require staged immutable object + conditional swap; never overwrite in place. */
export function preflightPrivateCipherRotation(candidate: CipherRotationCandidate, current: PrivateCipherSnapshot, crypto: VersionedPrivacyCrypto) {
  validate(current);
  if (!candidate || candidate.mode !== 'CANDIDATE_ONLY' || candidate.applied !== false || candidate.action !== 'REENCRYPT'
    || JSON.stringify(candidate.binding) !== JSON.stringify(binding(current))
    || !eq(candidate.expectedCipherSha256, privateCipherDigest(current.cipher))
    || !eq(candidate.replacementCipherSha256, privateCipherDigest(candidate.replacement))
    || candidate.replacement.version !== crypto.keyVersion || candidate.replacement.format !== 'GCM2') fail('私密資料輪替版本已改變');
  const old = checkedPlaintext(current, crypto);
  try {
    const next = crypto.decrypt(candidate.replacement, current.aad);
    try { if (!next.equals(old)) fail(); } finally { next.fill(0); }
  } finally { old.fill(0); }
  return {
    mode: 'CANDIDATE_ONLY' as const, applied: false as const,
    expectedRevision: current.revision, expectedCipherSha256: candidate.expectedCipherSha256,
    operationKey: current.operationKey, ownerId: current.ownerId,
    storageProtocol: current.kind === 'DOCUMENT' ? 'STAGE_IMMUTABLE_OBJECT_THEN_CONDITIONAL_DB_SWAP' as const : 'LOCKED_TRANSACTION_COMPARE_AND_SWAP' as const,
    replacementKeyVersion: candidate.replacement.version,
  };
}
export interface PrivateRestoreManifest {
  manifestVersion: 'PRIVATE_RESTORE_CANDIDATE_V1';
  expectedRecordCount: number; snapshots: readonly PrivateCipherSnapshot[];
  /** Digest of the exact ordered manifest; operator must compare to separately held signed backup inventory. */
  inventorySha256: string;
}
export function privateRestoreInventoryDigest(snapshots: readonly PrivateCipherSnapshot[]): string {
  return digest(JSON.stringify(snapshots.map(s => [binding(s), s.state, privateCipherDigest(s.cipher)])));
}
/** Full bounded preflight only; all records must decrypt and pass exact inventory checks.
 * Does not imply backup authenticity, freshness, external restore success, or authority to restore. */
export function preflightPrivateRestore(manifest: PrivateRestoreManifest, crypto: VersionedPrivacyCrypto) {
  if (!manifest || manifest.manifestVersion !== 'PRIVATE_RESTORE_CANDIDATE_V1'
    || !Array.isArray(manifest.snapshots) || manifest.snapshots.length < 1 || manifest.snapshots.length > 100
    || manifest.expectedRecordCount !== manifest.snapshots.length || !hash(manifest.inventorySha256)
    || !eq(manifest.inventorySha256, privateRestoreInventoryDigest(manifest.snapshots))) fail('私密備份清單前檢未通過');
  const ids = new Set<string>(), versions = new Set<string>();
  for (const snapshot of manifest.snapshots) {
    const id = `${snapshot.kind}:${snapshot.ownerId}:${snapshot.id}`;
    if (ids.has(id)) fail('私密備份清單重複'); ids.add(id);
    const bytes = checkedPlaintext(snapshot, crypto); bytes.fill(0); versions.add(snapshot.cipher.version);
  }
  return { mode: 'DRY_RUN_ONLY' as const, applied: false as const, verifiedRecords: ids.size, requiredKeyVersions: Array.from(versions).sort(), inventorySha256: manifest.inventorySha256, externalAuthenticityVerified: false as const, liveRestoreVerified: false as const };
}

export interface HistoricalIdentityReview {
  ownerId: number; revision: number; reviewId: string; fingerprintVersion: string;
  status: 'APPROVED' | 'REJECTED' | 'UNKNOWN';
  identity: { ownerId: number; verifiedSubjectKey: string; purchaserSubjectKey: string; applicantSubjectKey: string; documentIds: string[] };
  bank: { ownerId: number; verifiedSubjectKey: string; accountHolderSubjectKey: string; bankAccountToken: string };
}
export interface PrivateIdentityMaterial { country: string; identityNumber: string; bankCode: string; accountNumber: string; }
/** All identities and bank subject keys must independently match the SAME retained HMAC version.
 * Does not approve the human review, remove expiry checks, or replace original authority. */
export function verifyHistoricalIdentityContinuity(review: HistoricalIdentityReview, material: PrivateIdentityMaterial, crypto: VersionedPrivacyCrypto) {
  if (!review || review.status !== 'APPROVED' || !Number.isSafeInteger(review.ownerId) || review.ownerId < 1
    || !Number.isSafeInteger(review.revision) || review.revision < 0 || !review.reviewId
    || !crypto.hasFingerprintVersion(review.fingerprintVersion)
    || review.identity.ownerId !== review.ownerId || review.bank.ownerId !== review.ownerId
    || review.identity.documentIds.length !== 3 || new Set(review.identity.documentIds).size !== 3) fail('本人核對版本未確認');
  const fingerprint = review.identity.verifiedSubjectKey;
  if (!fingerprint.startsWith(`${review.fingerprintVersion}_`)
    || [review.identity.purchaserSubjectKey, review.identity.applicantSubjectKey, review.bank.verifiedSubjectKey, review.bank.accountHolderSubjectKey].some(k => !eq(k, fingerprint))
    || !review.bank.bankAccountToken.startsWith(`${review.fingerprintVersion}_`)
    || !crypto.matchesFingerprint(fingerprint, material.country, material.identityNumber)
    || !crypto.matchesBankToken(review.bank.bankAccountToken, material.bankCode, material.accountNumber)) fail('本人核對不一致');
  return { mode: 'CANDIDATE_ONLY' as const, applied: false as const, ownerId: review.ownerId, reviewId: review.reviewId, expectedRevision: review.revision, fromVersion: review.fingerprintVersion, toVersion: crypto.fingerprintVersion, currentFingerprint: crypto.fingerprint(material.country, material.identityNumber), currentBankToken: crypto.bankToken(material.bankCode, material.accountNumber) };
}
/** For annual deduplication: compare the already-authorised historic fingerprint to the CURRENT
 * trusted identity material, NOT two version strings or client-supplied alias lists. No DB writes. */
export function matchesAnnualIdentityFingerprint(stored: { ownerId: number; fingerprint: string }, currentOwnerId: number, current: Pick<PrivateIdentityMaterial, 'country' | 'identityNumber'>, crypto: VersionedPrivacyCrypto): boolean {
  if (!Number.isSafeInteger(currentOwnerId) || currentOwnerId < 1 || stored.ownerId !== currentOwnerId) fail('本人核對無權限');
  return crypto.matchesFingerprint(stored.fingerprint, current.country, current.identityNumber);
}

export interface AnnualIdentityClaimRow { id: string; ownerId: number; year: number; subjectKey: string; }
/** Internal, already-authorised transaction data only. Cross-account dedup is necessary: the same
 * real person may have more than one login. Never accept an alias list from the client.
 * The caller must retain existing annual lock/first-purchase/financial gates and complete SQL scope. */
export function findAnnualIdentityMatches(input: {
  year: number; currentOwnerId: number; verifiedReviewId: string;
  current: Pick<PrivateIdentityMaterial, 'country' | 'identityNumber'>;
  currentSubjectKey: string;
  rows: readonly AnnualIdentityClaimRow[]; scopeComplete: boolean;
}, crypto: VersionedPrivacyCrypto): { mode: 'CANDIDATE_ONLY'; applied: false; matchingClaimIds: string[]; aliasCount: number } {
  if (!input.scopeComplete || !Number.isSafeInteger(input.year) || input.year < 2000 || input.year > 9999
    || !Number.isSafeInteger(input.currentOwnerId) || input.currentOwnerId < 1 || !input.verifiedReviewId
    || !Array.isArray(input.rows) || input.rows.length > 1000
    || !crypto.matchesFingerprint(input.currentSubjectKey, input.current.country, input.current.identityNumber)) fail('年度本人核對範圍未確認');
  const ids = new Set<string>(), matches: string[] = [];
  for (const row of input.rows) {
    if (!row || !row.id || ids.has(row.id) || !Number.isSafeInteger(row.ownerId) || row.ownerId < 1 || row.year !== input.year) fail('年度本人核對範圍未確認');
    ids.add(row.id);
    // Unknown version is not a non-match: otherwise rotation could silently permit another payout.
    const samePerson = crypto.matchesFingerprint(row.subjectKey, input.current.country, input.current.identityNumber);
    if (samePerson || row.ownerId === input.currentOwnerId) matches.push(row.id);
  }
  return { mode: 'CANDIDATE_ONLY', applied: false, matchingClaimIds: matches, aliasCount: crypto.fingerprintCandidates(input.current.country, input.current.identityNumber).length };
}
