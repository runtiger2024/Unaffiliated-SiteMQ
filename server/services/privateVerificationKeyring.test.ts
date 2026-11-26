import { createCipheriv, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createPrivacyCrypto, readPrivacyKeyringEnvironment, type PrivacyCryptoConfig, type PrivateCipher } from './privateVerificationKeyring';
const aes1 = Buffer.alloc(32, 1), aes2 = Buffer.alloc(32, 3), h1 = Buffer.alloc(32, 2), h2 = Buffer.alloc(32, 4);
export const config: PrivacyCryptoConfig = { cipherFormat: 'GCM2', keyVersion: 'aes_2026', fingerprintVersion: 'hmac_2026', encryptionKeys: [{ version: 'aes_2025', key: aes1 }, { version: 'aes_2026', key: aes2 }], fingerprintKeys: [{ version: 'hmac_2025', key: h1 }, { version: 'hmac_2026', key: h2 }] };
function legacy(data: string, aad: string): PrivateCipher {
  const iv = Buffer.alloc(12, 7), cipher = createCipheriv('aes-256-gcm', aes1, iv); cipher.setAAD(Buffer.from(aad));
  const encrypted = Buffer.concat([cipher.update(Buffer.from(data)), cipher.final()]);
  return { version: 'aes_2025', iv: iv.toString('base64'), data: encrypted.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}
describe('02 crypto keyring synthetic keys only', () => {
  it('decrypts independent pre-change legacy ciphertext under retained version', () => {
    const c = createPrivacyCrypto(config), old = legacy('synthetic legacy', 'application:1:synthetic:1');
    expect(c.decrypt(old, 'application:1:synthetic:1').toString()).toBe('synthetic legacy');
    expect(c.keyVersions()).toEqual({ encryption: ['aes_2025', 'aes_2026'], fingerprint: ['hmac_2025', 'hmac_2026'] });
  });
  it('legacy single-key factory retains original four-field writer format until explicit selection', () => {
    const c = createPrivacyCrypto({ encryptionKey: aes1, keyVersion: 'aes_2025', fingerprintKey: h1, fingerprintVersion: 'hmac_2025' });
    const cipher = c.encrypt(Buffer.from('synthetic'), 'owner:1');
    expect(Object.keys(cipher).sort()).toEqual(['data', 'iv', 'tag', 'version']); expect(cipher.format).toBeUndefined();
    expect(c.decrypt(cipher, 'owner:1').toString()).toBe('synthetic');
  });
  it('new cipher is active version, randomized, bound to version/header/AAD', () => {
    const c = createPrivacyCrypto(config), a = c.encrypt(Buffer.from('new synthetic'), 'owner:1'), b = c.encrypt(Buffer.from('new synthetic'), 'owner:1');
    expect(a.format).toBe('GCM2'); expect(a.version).toBe('aes_2026'); expect(a.iv).not.toBe(b.iv);
    expect(c.decrypt(a, 'owner:1').toString()).toBe('new synthetic');
    for (const value of [{ ...a, version: 'aes_2025' }, { ...a, format: undefined }, { ...a, format: 'GCM3' }]) expect(() => c.decrypt(value as any, 'owner:1')).toThrow();
    expect(() => c.decrypt(a, 'owner:2')).toThrow();
  });
  it('unknown or retired AES key never falls back to active', () => {
    const old = legacy('synthetic legacy', 'owner:1'), c = createPrivacyCrypto(config);
    expect(() => c.decrypt({ ...old, version: 'unknown' }, 'owner:1')).toThrow();
    const active = createPrivacyCrypto({ encryptionKey: aes2, keyVersion: 'aes_2026', fingerprintKey: h2, fingerprintVersion: 'hmac_2026' });
    expect(() => active.decrypt(old, 'owner:1')).toThrow();
  });
  it.each(['iv', 'tag', 'data'])('strict canonical base64 and authentication reject modified %s', field => {
    const c = createPrivacyCrypto(config), value = c.encrypt(Buffer.from('secret synthetic'), 'owner:1');
    expect(() => c.decrypt({ ...value, [field]: value[field as 'iv' | 'tag' | 'data'] + '\n' }, 'owner:1')).toThrow();
    expect(() => c.decrypt({ ...value, [field]: 'AA==' }, 'owner:1')).toThrow();
  });
  it('empty bytes roundtrip without weakening AAD requirement', () => {
    const c = createPrivacyCrypto(config); expect(c.decrypt(c.encrypt(Buffer.alloc(0), 'empty:1'), 'empty:1')).toEqual(Buffer.alloc(0));
    expect(() => c.encrypt(Buffer.alloc(0), '')).toThrow();
  });
  it('legacy identity/bank HMAC vectors are exact; all retained candidates available', () => {
    const c = createPrivacyCrypto(config), expected = `hmac_2025_${createHmac('sha256', h1).update('identity\u0000TW\u0000SYNTHETIC0001').digest('hex')}`;
    expect(c.fingerprintCandidates('tw', 'ＳＹＮＴＨＥＴＩＣ-０００１')).toEqual([c.fingerprint('TW', 'SYNTHETIC0001'), expected]);
    expect(c.matchesFingerprint(expected, 'tw', 'synthetic-0001')).toBe(true);
    expect(c.matchesFingerprint(expected, 'TW', 'SYNTHETIC0002')).toBe(false);
    const bank = `hmac_2025_${createHmac('sha256', h1).update('bank\u0000001\u0000123456').digest('hex')}`;
    expect(c.bankTokenCandidates('001', '123456')).toContain(bank); expect(c.matchesBankToken(bank, '001', '123456')).toBe(true);
    expect(c.matchesFingerprint(bank, 'TW', 'SYNTHETIC0001')).toBe(false);
  });
  it('unknown/malformed HMAC refuses and underscores in version remain parseable', () => {
    const c = createPrivacyCrypto(config), token = c.fingerprint('TW', 'SYNTHETIC0001');
    expect(c.matchesFingerprint(token, 'TW', 'SYNTHETIC0001')).toBe(true);
    for (const v of ['unknown_' + 'a'.repeat(64), 'hmac_2025_abc', token.toUpperCase()]) expect(() => c.matchesFingerprint(v, 'TW', 'SYNTHETIC0001')).toThrow();
  });
  it.each([
    { ...config, keyVersion: 'missing' },
    { ...config, fingerprintVersion: 'missing' },
    { ...config, encryptionKeys: [{ version: 'aes_2026', key: Buffer.alloc(31) }] },
    { ...config, fingerprintKeys: [{ version: 'hmac_2026', key: Buffer.alloc(16) }] },
    { ...config, encryptionKeys: [{ version: '../aes', key: aes1 }] },
    { ...config, encryptionKeys: [{ version: 'aes_2026', key: aes1 }, { version: 'aes_2026', key: aes2 }] },
    { ...config, encryptionKeys: [{ version: 'aes_2025', key: aes1 }, { version: 'aes_2026', key: aes1 }] },
    { ...config, fingerprintKeys: [{ version: 'hmac_2026', key: aes2 }] },
  ])('invalid keyrings fail all operations closed %#', bad => {
    const c = createPrivacyCrypto(bad); expect(c.readiness().length).toBeGreaterThan(0);
    expect(() => c.encrypt(Buffer.from('synthetic'), 'owner:1')).toThrow(); expect(() => c.fingerprint('TW', 'SYNTHETIC')).toThrow();
  });
  it('copies key buffers and returned version arrays do not mutate configuration', () => {
    const a = Buffer.from(aes2), h = Buffer.from(h2), c = createPrivacyCrypto({ encryptionKey: a, keyVersion: 'v1', fingerprintKey: h, fingerprintVersion: 'h1' });
    const cipher = c.encrypt(Buffer.from('synthetic'), 'owner:1'), token = c.fingerprint('TW', 'SYNTHETIC'); a.fill(0); h.fill(0);
    c.keyVersions().encryption.splice(0); expect(c.decrypt(cipher, 'owner:1').toString()).toBe('synthetic'); expect(c.fingerprint('TW', 'SYNTHETIC')).toBe(token);
  });
  it('captures active version at construction; caller config mutations cannot drift encryption/header', () => {
    const cfg = { ...config }, c = createPrivacyCrypto(cfg), token = c.fingerprint('TW', 'SYNTHETIC');
    cfg.keyVersion = 'missing'; cfg.fingerprintVersion = 'missing';
    const cipher = c.encrypt(Buffer.from('synthetic'), 'owner:1');
    expect(cipher.version).toBe('aes_2026'); expect(c.keyVersion).toBe('aes_2026');
    expect(c.fingerprint('TW', 'SYNTHETIC')).toBe(token); expect(c.decrypt(cipher, 'owner:1').toString()).toBe('synthetic');
  });
  it('injected JSON keyring environment only; no automatic process env read', () => {
    const c = readPrivacyKeyringEnvironment({ PRIVATE_VERIFICATION_AES_KEY_VERSION: 'aes_2026', PRIVATE_VERIFICATION_HMAC_KEY_VERSION: 'hmac_2026', PRIVATE_VERIFICATION_AES_KEYRING_JSON: JSON.stringify(config.encryptionKeys!.map(e => ({ version: e.version, keyBase64: e.key.toString('base64') }))), PRIVATE_VERIFICATION_HMAC_KEYRING_JSON: JSON.stringify(config.fingerprintKeys!.map(e => ({ version: e.version, keyBase64: e.key.toString('base64') }))) });
    expect(c.readiness()).toEqual([]); expect(c.decrypt(legacy('synthetic legacy', 'owner:1'), 'owner:1').toString()).toBe('synthetic legacy');
    expect(readPrivacyKeyringEnvironment({}).readiness().length).toBeGreaterThan(0);
  });
  it.each(['{bad', '{}', '[{"version":"bad","keyBase64":"!!!"}]'])('malformed explicit JSON refuses even when legacy config is valid %s', json => {
    const c = readPrivacyKeyringEnvironment({ PRIVATE_VERIFICATION_AES_KEY_VERSION: 'v1', PRIVATE_VERIFICATION_HMAC_KEY_VERSION: 'h1', PRIVATE_VERIFICATION_AES_KEY_BASE64: aes1.toString('base64'), PRIVATE_VERIFICATION_HMAC_KEY_BASE64: h1.toString('base64'), PRIVATE_VERIFICATION_AES_KEYRING_JSON: json });
    expect(c.readiness().length).toBeGreaterThan(0); expect(() => c.encrypt(Buffer.from('synthetic'), 'owner:1')).toThrow();
  });
});
