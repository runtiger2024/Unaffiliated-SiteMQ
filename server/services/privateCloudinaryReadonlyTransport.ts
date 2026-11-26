import { createHash } from 'node:crypto';
import type { PrivateCloudinaryCredentials } from './privateCloudinaryAdapter';
import type { PrivateCloudinaryReadonlySetup, PrivateCloudinaryReadonlyTransport } from './privateCloudinaryReadonlyVerifier';

export interface PrivateCloudinaryReadonlyTransportDependencies {
  getCredentials: () => Promise<PrivateCloudinaryCredentials>;
  request?: typeof fetch;
  clock?: () => Date;
  timeoutMs?: number;
}
const MAX_JSON_BYTES = 256 * 1024;
const digest = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const fail = (code = 'PRIVATE_CLOUDINARY_READ_ONLY_UNKNOWN'): never => { throw new Error(code); };
const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return fail();
  return v as Record<string, unknown>;
};
const validHash = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const validKey = (v: unknown): v is string => typeof v === 'string' && v.length <= 255 && /^private-verification\/verifier\/[A-Za-z0-9_-]{16,128}$/.test(v);
const positiveVersion = (v: unknown): boolean => {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0;
  if (typeof v !== 'string' || !/^[1-9][0-9]{0,15}$/.test(v)) return false;
  const parsed = Number(v);
  return Number.isSafeInteger(parsed) && parsed > 0 && String(parsed) === v;
};
const hasPagination = (r: Record<string, unknown>) => Object.keys(r).some(k => /cursor|paginat|(?:^|_)page(?:_|$)|has_more|next_|total_count/i.test(k));

/** Pure constructor. No SDK global state, credentials, provider requests, setup writes, or cached observations. */
export function createPrivateCloudinaryReadonlyTransport(
  setup: PrivateCloudinaryReadonlySetup,
  deps: PrivateCloudinaryReadonlyTransportDependencies,
): PrivateCloudinaryReadonlyTransport {
  const fixed = Object.freeze({ ...setup, anchor: Object.freeze({ ...setup.anchor }), deletedProbe: Object.freeze({ ...setup.deletedProbe }) });
  const request = deps.request ?? globalThis.fetch, clock = deps.clock ?? (() => new Date()), getCredentials = deps.getCredentials;
  const timeoutMs = deps.timeoutMs ?? 15000;
  const a = fixed.anchor, d = fixed.deletedProbe;
  function validateSetup(now: number) {
    const original = `https://res.cloudinary.com/${fixed.cloudName}/raw/authenticated/${a.publicId}`;
    const derived = `https://res.cloudinary.com/${fixed.cloudName}/raw/authenticated/w_1/${a.publicId}`;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000 || typeof getCredentials !== 'function' ||
      !Number.isFinite(now) || fixed.source !== 'FORMAL_SERVER_OWNED_VERIFICATION' ||
      !/^[A-Za-z0-9_-]{8,160}$/.test(fixed.approvalReference) || /synthetic|fake|test|candidate/i.test(fixed.approvalReference) ||
      !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(fixed.cloudName) || !validHash(fixed.credentialSha256) ||
      !validKey(a.publicId) || !validKey(d.publicId) || a.publicId === d.publicId ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(a.assetId) || !Number.isSafeInteger(a.version) || a.version < 1 ||
      !Number.isSafeInteger(a.byteLength) || a.byteLength < 1 || a.byteLength > 8192 || !validHash(a.payloadSha256) ||
      a.noPii !== true || a.authenticatedRawPut !== true || a.backupDisabledAtPut !== true || d.fixedSyntheticDeleteAbsent !== true ||
      !Number.isFinite(Date.parse(fixed.setupVerifiedAt)) || Date.parse(fixed.setupVerifiedAt) > now ||
      !Number.isFinite(Date.parse(d.deletedAt)) || Date.parse(d.deletedAt) < Date.parse(fixed.setupVerifiedAt) || Date.parse(d.deletedAt) > now ||
      fixed.anonymousOriginalUrl !== original || fixed.anonymousDerivedUrl !== derived) fail();
  }
  type Operation = { signal: AbortSignal; started: number; credentials: () => Promise<Readonly<PrivateCloudinaryCredentials>> };
  async function operation<T>(work: (op: Operation) => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    try {
      const started = clock().getTime(); validateSetup(started);
      const credentials = async () => {
        if (controller.signal.aborted) fail();
        const c = await getCredentials();
        if (!c || c.cloudName !== fixed.cloudName || !/^[0-9]{3,64}$/.test(c.apiKey) || !/^[A-Za-z0-9_-]{3,256}$/.test(c.apiSecret) ||
          digest(JSON.stringify([c.cloudName, c.apiKey, c.apiSecret])) !== fixed.credentialSha256 || controller.signal.aborted) fail();
        return Object.freeze({ cloudName: c.cloudName, apiKey: c.apiKey, apiSecret: c.apiSecret });
      };
      return await Promise.race([
        (async () => {
          await credentials(); // EVERY public method, including credential-free anonymous GET.
          const result = await work({ signal: controller.signal, started, credentials });
          await credentials(); // Reject rotation before releasing the observation.
          const completed = clock().getTime();
          if (controller.signal.aborted || !Number.isFinite(completed) || completed < started || completed - started > timeoutMs) fail();
          return result;
        })(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('PRIVATE_CLOUDINARY_READ_ONLY_UNKNOWN')); }, timeoutMs); }),
      ]);
    } catch (e) {
      // Preserve only our one safe interface-limit code. Never forward provider error/cause/URL/credentials.
      if (e instanceof Error && e.message === 'PRIVATE_CLOUDINARY_ANONYMOUS_NONEMPTY_BODY') return fail(e.message);
      return fail();
    } finally { if (timer) clearTimeout(timer); controller.abort(); }
  }
  function apiUrl(path: string, query = '') { return `https://api.cloudinary.com/v1_1/${fixed.cloudName}/${path}${query}`; }
  function resourceUrl(key: string) { return apiUrl(`resources/raw/authenticated/${encodeURIComponent(key)}`, '?versions=true'); }
  async function get(url: string, op: Operation, authority: 'admin' | 'download' | 'anonymous'): Promise<Response> {
    const c = await op.credentials();
    const u = new URL(url);
    const exactAdmin = url === apiUrl('config', '?settings=true') || url === resourceUrl(a.publicId) || url === resourceUrl(d.publicId);
    if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash ||
      (authority === 'admin' && (u.hostname !== 'api.cloudinary.com' || !exactAdmin)) ||
      (authority === 'download' && (u.hostname !== 'api.cloudinary.com' || u.pathname !== `/v1_1/${fixed.cloudName}/raw/download` ||
        u.searchParams.get('public_id') !== a.publicId || u.searchParams.get('api_key') !== c.apiKey ||
        u.searchParams.get('type') !== 'authenticated' || !validHash(u.searchParams.get('signature')))) ||
      (authority === 'anonymous' && (u.hostname !== 'res.cloudinary.com' || ![fixed.anonymousOriginalUrl, fixed.anonymousDerivedUrl].includes(url)))) fail();
    const headers: Record<string, string> = { 'cache-control': 'no-store', 'accept-encoding': 'identity' };
    if (authority === 'admin') { headers.authorization = `Basic ${Buffer.from(`${c.apiKey}:${c.apiSecret}`).toString('base64')}`; headers.accept = 'application/json'; }
    // Signed URL is confined to this backend request. Anonymous GET carries NO credentials/cookies.
    const response = await request(url, { method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: op.signal, headers });
    if (op.signal.aborted || response.redirected || response.status >= 300 && response.status < 400 || response.url && response.url !== url ||
      response.headers.get('content-encoding') && response.headers.get('content-encoding') !== 'identity') fail();
    return response;
  }
  async function bytes(response: Response, op: Operation, limit: number, exact?: number): Promise<Buffer> {
    const length = response.headers.get('content-length');
    if (length !== null && (!/^(?:0|[1-9][0-9]*)$/.test(length) || !Number.isSafeInteger(Number(length)) || Number(length) > limit) ||
      exact !== undefined && (length === null || Number(length) !== exact)) {
      if (limit === 0 && length !== null && /^[1-9][0-9]*$/.test(length)) fail('PRIVATE_CLOUDINARY_ANONYMOUS_NONEMPTY_BODY');
      fail();
    }
    if (!response.body) { if (limit !== 0) fail(); return Buffer.alloc(0); }
    const reader = response.body.getReader(), chunks: Uint8Array[] = []; let count = 0;
    const cancel = () => { void reader.cancel().catch(() => {}); };
    op.signal.addEventListener('abort', cancel, { once: true });
    try {
      for (;;) {
        const part = await reader.read();
        if (op.signal.aborted) fail();
        if (part.done) break;
        if (!(part.value instanceof Uint8Array)) fail();
        count += part.value.byteLength;
        if (count > limit) { if (limit === 0) fail('PRIVATE_CLOUDINARY_ANONYMOUS_NONEMPTY_BODY'); fail(); }
        chunks.push(part.value);
      }
      if (length !== null && count !== Number(length) || exact !== undefined && count !== exact) fail();
      return Buffer.concat(chunks, count);
    } catch (e) { cancel(); throw e; }
    finally { op.signal.removeEventListener('abort', cancel); reader.releaseLock(); }
  }
  async function json(response: Response, op: Operation): Promise<Record<string, unknown>> {
    const contentType = response.headers.get('content-type');
    if (!contentType || !/^application\/json(?:\s*;|$)/i.test(contentType)) fail();
    const body = await bytes(response, op, MAX_JSON_BYTES);
    return record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)));
  }
  function anchorResource(r: Record<string, unknown>) {
    const versions = r.versions;
    if (!Array.isArray(versions)) return fail();
    if (r.public_id !== a.publicId || r.asset_id !== a.assetId || r.version !== a.version || r.bytes !== a.byteLength ||
      r.resource_type !== 'raw' || r.type !== 'authenticated' || r.backup !== undefined && r.backup !== false ||
      r.access_control !== undefined && (!Array.isArray(r.access_control) || r.access_control.length !== 0) ||
      hasPagination(r) || versions.length > 1000) fail();
    // Missing backup is NOT evidence. Original backup:false PUT fact + COMPLETE versions array are both required.
    for (const value of versions) {
      const v = record(value);
      if (hasPagination(v) || v.restorable !== false || typeof v.version_id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(v.version_id) ||
        !positiveVersion(v.version) || typeof v.format !== 'string' || v.format.length > 64 ||
        !Number.isSafeInteger(v.size) || Number(v.size) < 0 || typeof v.time !== 'string' || !Number.isFinite(Date.parse(v.time))) fail();
    }
    const custom = record(record(r.context).custom);
    if (custom.pv_payload_sha256 !== a.payloadSha256 || custom.pv_payload_bytes !== String(a.byteLength)) fail();
    return { publicId: a.publicId, assetId: a.assetId, version: a.version, bytes: a.byteLength, payloadSha256: a.payloadSha256,
      resourceType: 'raw' as const, deliveryType: 'authenticated' as const, versions, context: custom };
  }
  async function readResource(op: Operation) {
    const response = await get(resourceUrl(a.publicId), op, 'admin');
    if (response.status !== 200) fail();
    return anchorResource(await json(response, op));
  }
  function signedDownload(c: Readonly<PrivateCloudinaryCredentials>, seconds: number): string {
    // SDK 2.9.0 api_string_to_sign signature_version=2, sha256; namespace excludes '&', so no ambiguous parameters.
    const params: Record<string, string> = { timestamp: String(seconds), public_id: a.publicId, type: 'authenticated', attachment: 'true', expires_at: String(seconds + 30) };
    const toSign = Object.entries(params).sort(([x], [y]) => x.localeCompare(y)).map(([k, v]) => `${k}=${v}`.replace(/&/g, '%26')).join('&');
    return `${apiUrl('raw/download')}?${new URLSearchParams({ ...params, signature: digest(toSign + c.apiSecret), api_key: c.apiKey })}`;
  }
  return Object.freeze({
    readScopedStoragePolicy: (binding: { cloudName: string; credentialSha256: string; anchorPublicId: string }) => operation(async op => {
      if (binding.cloudName !== fixed.cloudName || binding.credentialSha256 !== fixed.credentialSha256 || binding.anchorPublicId !== a.publicId) fail();
      const response = await get(apiUrl('config', '?settings=true'), op, 'admin');
      if (response.status !== 200 || (await json(response, op)).cloud_name !== fixed.cloudName) fail();
      await readResource(op);
      return { cloudName: fixed.cloudName, credentialSha256: fixed.credentialSha256, anchorPublicId: a.publicId,
        resourceType: 'raw' as const, deliveryType: 'authenticated' as const, restorableBackupVersions: 0 as const };
    }),
    readAnchor: (publicId: string) => operation(async op => {
      if (publicId !== a.publicId) fail();
      const before = await readResource(op), c = await op.credentials(), seconds = Math.floor(clock().getTime() / 1000);
      if (!Number.isSafeInteger(seconds) || seconds < 1) fail();
      const response = await get(signedDownload(c, seconds), op, 'download');
      if (response.status !== 200) fail();
      const body = await bytes(response, op, a.byteLength, a.byteLength);
      if (digest(body) !== a.payloadSha256 || Math.floor(clock().getTime() / 1000) >= seconds + 30) fail();
      const after = await readResource(op);
      if (JSON.stringify(before) !== JSON.stringify(after)) fail();
      return { publicId: a.publicId, assetId: a.assetId, version: a.version, resourceType: 'raw' as const, deliveryType: 'authenticated' as const, backup: false as const, bytes: new Uint8Array(body) };
    }),
    readAnonymous: (url: string) => operation(async op => {
      if (url !== fixed.anonymousOriginalUrl && url !== fixed.anonymousDerivedUrl) fail();
      const response = await get(url, op, 'anonymous');
      if (![401, 403, 404].includes(response.status)) fail();
      await bytes(response, op, 0); // MUST see actual EOF; do not discard a denial body or substitute HEAD.
      return { status: response.status, redirected: false as const, bodyBytes: 0 as const };
    }),
    readDeletedProbe: (publicId: string) => operation(async op => {
      if (publicId !== d.publicId) fail();
      const response = await get(resourceUrl(d.publicId), op, 'admin');
      if (response.status !== 404) fail();
      const r = await json(response, op), error = record(r.error);
      // Real exact HTTP 404 + parsed provider error envelope. Never interpret a 'not found' string or thrown exception.
      if (typeof error.message !== 'string' || !error.message || error.http_code !== undefined && error.http_code !== 404 ||
        r.http_code !== undefined && r.http_code !== 404 || r.public_id !== undefined && r.public_id !== d.publicId ||
        r.resource_type !== undefined && r.resource_type !== 'raw' || r.type !== undefined && r.type !== 'authenticated') fail();
      return { publicId: d.publicId, structuredProviderHttpCode: 404 as const };
    }),
  });
}
