import { createCipheriv, createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createPrivacyCrypto } from './privateVerificationKeyring';
import { findAnnualIdentityMatches, matchesAnnualIdentityFingerprint, preflightPrivateCipherRotation, preflightPrivateRestore, preparePrivateCipherRotation, privateCipherDigest, privateRestoreInventoryDigest, verifyHistoricalIdentityContinuity, type HistoricalIdentityReview, type PrivateCipherSnapshot } from './privateVerificationKeyMaintenance';
const keys = { cipherFormat: 'GCM2' as const, keyVersion: 'aes2', fingerprintVersion: 'hmac2', encryptionKeys: [{ version: 'aes1', key: Buffer.alloc(32, 1) }, { version: 'aes2', key: Buffer.alloc(32, 3) }], fingerprintKeys: [{ version: 'hmac1', key: Buffer.alloc(32, 2) }, { version: 'hmac2', key: Buffer.alloc(32, 4) }] };
const c = createPrivacyCrypto(keys), old = createPrivacyCrypto({ encryptionKey: Buffer.alloc(32, 1), keyVersion: 'aes1', fingerprintKey: Buffer.alloc(32, 2), fingerprintVersion: 'hmac1' });
const sha = (v: string) => createHash('sha256').update(v).digest('hex');
function snapshot(): PrivateCipherSnapshot {
  const aad = 'application:1:synthetic:1', data = Buffer.from('synthetic private data'), iv = Buffer.alloc(12, 9), cipher = createCipheriv('aes-256-gcm', Buffer.alloc(32, 1), iv); cipher.setAAD(Buffer.from(aad));
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return { kind: 'APPLICATION', id: 'synthetic', ownerId: 1, revision: 7, operationKey: 'synthetic_rotation_01', aad, state: 'LIVE', cipher: { version: 'aes1', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64') }, plaintextSha256: sha(data.toString()), byteLength: data.length };
}
const material = { country: 'TW', identityNumber: 'SYNTHETIC0001', bankCode: '001', accountNumber: '123456' };
function review(): HistoricalIdentityReview {
  const f = old.fingerprint(material.country, material.identityNumber);
  return { ownerId: 1, revision: 7, reviewId: 'synthetic_review', fingerprintVersion: 'hmac1', status: 'APPROVED', identity: { ownerId: 1, verifiedSubjectKey: f, purchaserSubjectKey: f, applicantSubjectKey: f, documentIds: ['doc1', 'doc2', 'doc3'] }, bank: { ownerId: 1, verifiedSubjectKey: f, accountHolderSubjectKey: f, bankAccountToken: old.bankToken(material.bankCode, material.accountNumber) } };
}
describe('02 pure candidate reencrypt / restore synthetic only', () => {
  it('prechecks legacy integrity then generates independently verified active ciphertext without mutating original', () => {
    const s = snapshot(), before = JSON.stringify(s), candidate = preparePrivateCipherRotation(s, c);
    expect(JSON.stringify(s)).toBe(before); expect(candidate.applied).toBe(false); expect(candidate.mode).toBe('CANDIDATE_ONLY');
    expect(candidate.replacement.version).toBe('aes2'); expect(c.decrypt(candidate.replacement, s.aad).toString()).toBe('synthetic private data');
    expect(candidate.expectedCipherSha256).toBe(privateCipherDigest(s.cipher));
    expect(preflightPrivateCipherRotation(candidate, s, c)).toMatchObject({ applied: false, expectedRevision: 7, operationKey: s.operationKey, storageProtocol: 'LOCKED_TRANSACTION_COMPARE_AND_SWAP' });
  });
  it('no implicit writer format switch: rotation candidate requires explicit GCM2 selection', () => {
    expect(() => preparePrivateCipherRotation(snapshot(), createPrivacyCrypto({ ...keys, cipherFormat: 'LEGACY' }))).toThrow();
  });
  it.each([
    { ownerId: 2 }, { revision: 8 }, { aad: 'application:2:synthetic:1' }, { operationKey: 'synthetic_rotation_02' },
    { state: 'UNKNOWN' }, { state: 'DELETED' }, { plaintextSha256: sha('different') }, { byteLength: 0 }, { id: 'another' },
  ])('fails CAS preflight on changed original binding %#', patch => {
    const s = snapshot(), candidate = preparePrivateCipherRotation(s, c);
    expect(() => preflightPrivateCipherRotation(candidate, { ...s, ...patch } as PrivateCipherSnapshot, c)).toThrow();
  });
  it('same revision but reencrypted original fails ciphertext CAS', () => {
    const s = snapshot(), candidate = preparePrivateCipherRotation(s, c);
    expect(() => preflightPrivateCipherRotation(candidate, { ...s, cipher: old.encrypt(Buffer.from('synthetic private data'), s.aad) }, c)).toThrow();
  });
  it('candidate tampering and a non-active target cannot pass even with recomputed digest', () => {
    const s = snapshot(), candidate = preparePrivateCipherRotation(s, c);
    const malicious = c.encrypt(Buffer.from('not the original'), s.aad);
    expect(() => preflightPrivateCipherRotation({ ...candidate, replacement: malicious, replacementCipherSha256: privateCipherDigest(malicious) }, s, c)).toThrow();
    const retired = old.encrypt(Buffer.from('synthetic private data'), s.aad);
    expect(() => preflightPrivateCipherRotation({ ...candidate, replacement: retired, replacementCipherSha256: privateCipherDigest(retired) }, s, c)).toThrow();
    expect(() => preflightPrivateCipherRotation({ ...candidate, applied: true } as any, s, c)).toThrow();
  });
  it.each([{ state: 'DELETED' }, { state: 'UNKNOWN' }, { plaintextSha256: sha('bad') }, { revision: -1 }, { ownerId: 0 }, { operationKey: 'short' }, { byteLength: 9000000 }, { aad: '' }])('preparation failure never modifies original %#', patch => {
    const s = { ...snapshot(), ...patch } as PrivateCipherSnapshot, before = JSON.stringify(s);
    expect(() => preparePrivateCipherRotation(s, c)).toThrow(); expect(JSON.stringify(s)).toBe(before);
  });
  it('unknown key and corrupt cipher cannot produce a candidate', () => {
    const s = snapshot(); expect(() => preparePrivateCipherRotation({ ...s, cipher: { ...s.cipher, version: 'missing' } }, c)).toThrow();
    expect(() => preparePrivateCipherRotation({ ...s, cipher: { ...s.cipher, tag: Buffer.alloc(16).toString('base64') } }, c)).toThrow();
  });
  it('DOCUMENT plan requires private immutable binding and forbids in-place DB/object atomicity claim', () => {
    const s: PrivateCipherSnapshot = { ...snapshot(), kind: 'DOCUMENT', objectBinding: { key: 'private-verification/1/synthetic/doc1', metadataSha256: sha('synthetic metadata') } };
    const candidate = preparePrivateCipherRotation(s, c);
    expect(preflightPrivateCipherRotation(candidate, s, c).storageProtocol).toBe('STAGE_IMMUTABLE_OBJECT_THEN_CONDITIONAL_DB_SWAP');
    expect(() => preparePrivateCipherRotation({ ...s, objectBinding: undefined }, c)).toThrow();
    expect(() => preparePrivateCipherRotation({ ...s, objectBinding: { ...s.objectBinding!, key: 'public/doc1' } }, c)).toThrow();
    expect(() => preflightPrivateCipherRotation(candidate, { ...s, objectBinding: { ...s.objectBinding!, metadataSha256: sha('other') } }, c)).toThrow();
  });
  it('bounded complete restore decrypts old and new versions, returns no plaintext and never applies', () => {
    const first = snapshot(), second = { ...snapshot(), id: 'synthetic2', cipher: c.encrypt(Buffer.from('synthetic private data'), first.aad) }, snapshots = [first, second];
    const result = preflightPrivateRestore({ manifestVersion: 'PRIVATE_RESTORE_CANDIDATE_V1', expectedRecordCount: 2, snapshots, inventorySha256: privateRestoreInventoryDigest(snapshots) }, c);
    expect(result).toMatchObject({ mode: 'DRY_RUN_ONLY', applied: false, verifiedRecords: 2, requiredKeyVersions: ['aes1', 'aes2'], externalAuthenticityVerified: false, liveRestoreVerified: false });
    expect(JSON.stringify(result)).not.toContain('synthetic private data');
  });
  it('restore rejects incomplete, duplicate, changed, unknown, deleted and retired manifests', () => {
    const run = (snapshots: PrivateCipherSnapshot[], count = snapshots.length, inventory = privateRestoreInventoryDigest(snapshots)) => preflightPrivateRestore({ manifestVersion: 'PRIVATE_RESTORE_CANDIDATE_V1', expectedRecordCount: count, snapshots, inventorySha256: inventory }, c);
    expect(() => run([], 0)).toThrow(); expect(() => run([snapshot()], 2)).toThrow(); expect(() => run([snapshot(), snapshot()])).toThrow();
    expect(() => run([snapshot()], 1, sha('not manifest'))).toThrow(); expect(() => run([{ ...snapshot(), state: 'DELETED' }])).toThrow();
    expect(() => run([{ ...snapshot(), cipher: { ...snapshot().cipher, version: 'unknown' } }])).toThrow();
    expect(() => run(Array.from({ length: 101 }, (_, i) => ({ ...snapshot(), id: `synthetic${i}` })))).toThrow();
  });
});
describe('02 HMAC review and annual continuity does not approve authority', () => {
  it('all historic identity and bank keys verify before producing current-only candidate; unchanged original', () => {
    const r = review(), before = JSON.stringify(r), candidate = verifyHistoricalIdentityContinuity(r, material, c);
    expect(candidate).toMatchObject({ applied: false, expectedRevision: 7, fromVersion: 'hmac1', toVersion: 'hmac2', currentFingerprint: c.fingerprint('TW', 'SYNTHETIC0001'), currentBankToken: c.bankToken('001', '123456') });
    expect(JSON.stringify(r)).toBe(before);
  });
  it.each(['purchaserSubjectKey', 'applicantSubjectKey'])('mixed identity %s fails', field => {
    const r = review(); (r.identity as any)[field] = c.fingerprint('TW', material.identityNumber);
    expect(() => verifyHistoricalIdentityContinuity(r, material, c)).toThrow();
  });
  it.each(['verifiedSubjectKey', 'accountHolderSubjectKey', 'bankAccountToken'])('mixed bank %s fails', field => {
    const r = review(); (r.bank as any)[field] = c.fingerprint('TW', material.identityNumber);
    expect(() => verifyHistoricalIdentityContinuity(r, material, c)).toThrow();
  });
  it('wrong identity, bank account, owner, status, version, documents fail closed', () => {
    for (const m of [{ ...material, identityNumber: 'OTHER' }, { ...material, accountNumber: '654321' }]) expect(() => verifyHistoricalIdentityContinuity(review(), m, c)).toThrow();
    for (const patch of [{ ownerId: 2 }, { fingerprintVersion: 'missing' }, { status: 'REJECTED' }, { status: 'UNKNOWN' }]) expect(() => verifyHistoricalIdentityContinuity({ ...review(), ...patch } as HistoricalIdentityReview, material, c)).toThrow();
    const r = review(); r.identity.documentIds = ['doc1', 'doc1', 'doc3']; expect(() => verifyHistoricalIdentityContinuity(r, material, c)).toThrow();
  });
  it('annual same-owner matching survives rotation and different subject is not deduplicated', () => {
    const fingerprint = old.fingerprint('TW', material.identityNumber);
    expect(matchesAnnualIdentityFingerprint({ ownerId: 1, fingerprint }, 1, material, c)).toBe(true);
    expect(matchesAnnualIdentityFingerprint({ ownerId: 1, fingerprint }, 1, { ...material, identityNumber: 'OTHER' }, c)).toBe(false);
    expect(() => matchesAnnualIdentityFingerprint({ ownerId: 1, fingerprint }, 2, material, c)).toThrow();
    expect(() => matchesAnnualIdentityFingerprint({ ownerId: 1, fingerprint: 'unknown_' + 'a'.repeat(64) }, 1, material, c)).toThrow();
  });
  it('annual dedup catches same person across login accounts and key rotation without client aliases', () => {
    const input = { year: 2026, currentOwnerId: 1, verifiedReviewId: 'synthetic_review', current: material, currentSubjectKey: c.fingerprint('TW', material.identityNumber), scopeComplete: true, rows: [
      { id: 'old_other_account', ownerId: 2, year: 2026, subjectKey: old.fingerprint('TW', material.identityNumber) },
      { id: 'new_other_account', ownerId: 3, year: 2026, subjectKey: c.fingerprint('TW', material.identityNumber) },
      { id: 'same_account_other_person', ownerId: 1, year: 2026, subjectKey: old.fingerprint('TW', 'OTHER') },
      { id: 'different_person', ownerId: 4, year: 2026, subjectKey: old.fingerprint('TW', 'OTHER') },
    ] };
    expect(findAnnualIdentityMatches(input, c)).toEqual({ mode: 'CANDIDATE_ONLY', applied: false, aliasCount: 2, matchingClaimIds: ['old_other_account', 'new_other_account', 'same_account_other_person'] });
    expect(() => findAnnualIdentityMatches({ ...input, scopeComplete: false }, c)).toThrow();
    expect(() => findAnnualIdentityMatches({ ...input, currentSubjectKey: c.fingerprint('TW', 'OTHER') }, c)).toThrow();
    expect(() => findAnnualIdentityMatches({ ...input, rows: [{ id: 'unknown', ownerId: 2, year: 2026, subjectKey: 'retired_' + 'a'.repeat(64) }] }, c)).toThrow();
    expect(() => findAnnualIdentityMatches({ ...input, rows: [{ ...input.rows[0], year: 2025 }] }, c)).toThrow();
  });
});
