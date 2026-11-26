import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { TRPCError } from '@trpc/server';

export interface PrivateCipher { version: string; iv: string; tag: string; data: string; format?: 'GCM2'; }
export interface PrivacyCrypto {
  keyVersion: string; fingerprintVersion: string;
  readiness(): string[];
  encrypt(data: Uint8Array, aad: string): PrivateCipher;
  decrypt(value: PrivateCipher, aad: string): Buffer;
  fingerprint(country: string, identityNumber: string): string;
  bankToken(bankCode: string, accountNumber: string): string;
}
export interface PrivacyKey { version: string; key: Buffer; }
export interface PrivacyCryptoConfig {
  encryptionKey?: Buffer; keyVersion?: string; fingerprintKey?: Buffer; fingerprintVersion?: string;
  /** Explicit retained historical keys. Never automatically fetched or retired. */
  encryptionKeys?: readonly PrivacyKey[]; fingerprintKeys?: readonly PrivacyKey[];
  /** Preserve old readers by default. GCM2 must be explicitly selected after reader rollout. */
  cipherFormat?: 'LEGACY' | 'GCM2';
}
export interface VersionedPrivacyCrypto extends PrivacyCrypto {
  keyVersions(): { encryption: string[]; fingerprint: string[] };
  hasFingerprintVersion(version: string): boolean;
  fingerprintCandidates(country: string, identityNumber: string): string[];
  bankTokenCandidates(bankCode: string, accountNumber: string): string[];
  matchesFingerprint(value: string, country: string, identityNumber: string): boolean;
  matchesBankToken(value: string, bankCode: string, accountNumber: string): boolean;
}
const validVersion = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(v);
function fail(message = '私密資料設定或完整性驗證未完成'): never { throw new TRPCError({ code: 'PRECONDITION_FAILED', message }); }
const canonicalIdentity = (country: string, id: string) => `${country.normalize('NFKC').toUpperCase()}\u0000${id.normalize('NFKC').replace(/[\s-]/g, '').toUpperCase()}`;
const equal = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
function decode(value: unknown, length?: number): Buffer {
  if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) fail('私密資料格式無效');
  const bytes = Buffer.from(value as string, 'base64');
  if (bytes.toString('base64') !== value || length !== undefined && bytes.length !== length) fail('私密資料格式無效');
  return bytes;
}
function boundAAD(value: PrivateCipher, aad: string): Buffer {
  if (typeof aad !== 'string' || !aad.length) fail('私密資料綁定無效');
  return Buffer.from(value.format === 'GCM2' ? JSON.stringify(['private-verification/AES-256-GCM/2', value.version, aad]) : aad);
}
/** Pure injected configuration; no env/DB/object/network reads. Key bytes are copied and never returned. */
export function createPrivacyCrypto(config: PrivacyCryptoConfig): VersionedPrivacyCrypto {
  const activeAES = config.keyVersion, activeHMAC = config.fingerprintVersion;
  const cipherFormat = config.cipherFormat ?? 'LEGACY';
  const errors: string[] = [];
  if (!['LEGACY', 'GCM2'].includes(cipherFormat)) errors.push('CIPHER_FORMAT_NOT_SUPPORTED');
  function ring(entries: readonly PrivacyKey[] | undefined, legacyKey: Buffer | undefined, active: string | undefined, aes: boolean) {
    const result = new Map<string, Buffer>();
    const add = (entry: PrivacyKey) => {
      if (!entry || !validVersion(entry.version) || !Buffer.isBuffer(entry.key) || (aes ? entry.key.length !== 32 : entry.key.length < 32)) { errors.push(aes ? 'AES_KEYRING_INVALID' : 'HMAC_KEYRING_INVALID'); return; }
      if (result.has(entry.version) || Array.from(result.values()).some(k => k.length === entry.key.length && timingSafeEqual(k, entry.key))) { errors.push(aes ? 'AES_KEYRING_DUPLICATE' : 'HMAC_KEYRING_DUPLICATE'); return; }
      result.set(entry.version, Buffer.from(entry.key));
    };
    if (entries && (!Array.isArray(entries) || entries.length > 32)) errors.push(aes ? 'AES_KEYRING_INVALID' : 'HMAC_KEYRING_INVALID');
    else for (const entry of entries ?? []) add(entry);
    if (legacyKey !== undefined) add({ version: active ?? '', key: legacyKey });
    if (!validVersion(active) || !result.has(active)) errors.push(aes ? 'AES_GCM_KEY_NOT_CONFIGURED' : 'IDENTITY_HMAC_KEY_NOT_CONFIGURED');
    return result;
  }
  const aes = ring(config.encryptionKeys, config.encryptionKey, activeAES, true);
  const hmac = ring(config.fingerprintKeys, config.fingerprintKey, activeHMAC, false);
  if (Array.from(aes.values()).some(a => Array.from(hmac.values()).some(h => a.length === h.length && timingSafeEqual(a, h)))) errors.push('AES_HMAC_KEYS_MUST_BE_SEPARATE');
  const readiness = () => Array.from(new Set(errors));
  const configured = () => { if (errors.length) fail('私密金鑰設定未完成'); };
  const token = (version: string, purpose: string, value: string) => `${version}_${createHmac('sha256', hmac.get(version)!).update(`${purpose}\u0000${value}`).digest('hex')}`;
  const candidates = (purpose: string, value: string) => { configured(); return [activeHMAC!, ...Array.from(hmac.keys()).filter(v => v !== activeHMAC).sort()].map(v => token(v, purpose, value)); };
  const matches = (stored: string, purpose: string, value: string) => {
    configured();
    const match = typeof stored === 'string' ? /^(.+)_([a-f0-9]{64})$/.exec(stored) : null;
    if (!match || !hmac.has(match[1])) fail('私密資料版本無法確認');
    return equal(stored, token(match[1], purpose, value));
  };
  return {
    keyVersion: activeAES ?? 'UNKNOWN', fingerprintVersion: activeHMAC ?? 'UNKNOWN', readiness,
    keyVersions: () => ({ encryption: Array.from(aes.keys()).sort(), fingerprint: Array.from(hmac.keys()).sort() }),
    hasFingerprintVersion: version => !errors.length && hmac.has(version),
    encrypt(data, aad) {
      configured();
      const value: PrivateCipher = { version: activeAES!, ...(cipherFormat === 'GCM2' ? { format: 'GCM2' as const } : {}), iv: '', tag: '', data: '' };
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', aes.get(value.version)!, iv);
      cipher.setAAD(boundAAD(value, aad));
      value.data = Buffer.concat([cipher.update(data), cipher.final()]).toString('base64');
      value.iv = iv.toString('base64'); value.tag = cipher.getAuthTag().toString('base64'); return value;
    },
    decrypt(value, aad) {
      configured();
      if (!value || !validVersion(value.version) || !aes.has(value.version)) fail('私密資料版本無法確認');
      if (value.format !== undefined && value.format !== 'GCM2') fail('私密資料格式無效');
      const iv = decode(value.iv, 12), tag = decode(value.tag, 16), data = decode(value.data);
      const decipher = createDecipheriv('aes-256-gcm', aes.get(value.version)!, iv);
      decipher.setAAD(boundAAD(value, aad)); decipher.setAuthTag(tag);
      try { return Buffer.concat([decipher.update(data), decipher.final()]); } catch { return fail('私密資料完整性驗證失敗'); }
    },
    fingerprint(country, id) { configured(); return token(activeHMAC!, 'identity', canonicalIdentity(country, id)); },
    bankToken(code, account) { configured(); return token(activeHMAC!, 'bank', `${code}\u0000${account}`); },
    fingerprintCandidates: (country, id) => candidates('identity', canonicalIdentity(country, id)),
    bankTokenCandidates: (code, account) => candidates('bank', `${code}\u0000${account}`),
    matchesFingerprint: (value, country, id) => matches(value, 'identity', canonicalIdentity(country, id)),
    matchesBankToken: (value, code, account) => matches(value, 'bank', `${code}\u0000${account}`),
  };
}

/** New environment shape is candidate-only until central opts in. This function reads ONLY its argument. */
export function readPrivacyKeyringEnvironment(env: Record<string, string | undefined>): VersionedPrivacyCrypto {
  let invalid = false;
  const legacy = (name: string) => { if (!env[name]) return undefined; try { return decode(env[name]); } catch { invalid = true; return undefined; } };
  const entries = (name: string): PrivacyKey[] | undefined => {
    const text = env[name]; if (!text) return undefined;
    try {
      if (text.length > 32768) throw new Error();
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length > 32) throw new Error();
      return parsed.map(e => {
        if (!e || Object.keys(e).sort().join(',') !== 'keyBase64,version' || !validVersion(e.version)) throw new Error();
        return { version: e.version, key: decode(e.keyBase64) };
      });
    } catch { invalid = true; return undefined; }
  };
  const config: PrivacyCryptoConfig = {
    keyVersion: env.PRIVATE_VERIFICATION_AES_KEY_VERSION, fingerprintVersion: env.PRIVATE_VERIFICATION_HMAC_KEY_VERSION,
    encryptionKeys: entries('PRIVATE_VERIFICATION_AES_KEYRING_JSON'), fingerprintKeys: entries('PRIVATE_VERIFICATION_HMAC_KEYRING_JSON'),
    cipherFormat: (env.PRIVATE_VERIFICATION_CIPHER_FORMAT ?? 'LEGACY') as PrivacyCryptoConfig['cipherFormat'],
    encryptionKey: legacy('PRIVATE_VERIFICATION_AES_KEY_BASE64'), fingerprintKey: legacy('PRIVATE_VERIFICATION_HMAC_KEY_BASE64'),
  };
  const crypto = createPrivacyCrypto(config);
  if (!invalid) return crypto;
  // Malformed explicit keyring must never silently fall back to legacy configuration.
  return createPrivacyCrypto({});
}
