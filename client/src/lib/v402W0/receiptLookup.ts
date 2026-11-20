import { cartKeySubject, matchesCartOperationReceipt, type MallCartOperationKind, type MallCartOperationReceipt } from '@shared/mall';
/** Cart kinds use operationResults.get; other direct names use their dedicated readers. */
export type DirectReceiptLookup =
  | { kind: MallCartOperationKind; subjectId: number; key: string; action: 'COMMITTED' }
  | { kind: 'mall_proof'; paymentId: number; key: string; action: 'SUBMITTED' }
  | { kind: 'mall_review'; paymentId: number; key: string; action: 'APPROVED' | 'REJECTED' }
  | { kind: 'shipment_proof'; shipmentId: number; key: string; action: 'SUBMITTED' }
  | { kind: 'admin_shipment_review'; shipmentId: number; key: string; action: 'APPROVED' | 'REJECTED' }
  | { kind: 'admin_claim_update'; packageId: number; key: string; action: 'UPDATE_CLAIM_PACKAGE' }
  | { kind: 'admin_claim_review'; packageId: number; key: string; action: 'APPROVE_CLAIM_REVIEW' | 'REJECT_CLAIM_REVIEW' }
  | { kind: 'admin_claim_assign'; packageId: number; key: string; action: 'ASSIGN_PACKAGE_USER' }
  | { kind: 'warehouse_exception'; key: string; action: 'CREATE'; caseId?: never }
  | { kind: 'warehouse_exception'; key: string; caseId: number; action: 'COMMENT' | 'HANDOFF' | 'ACCEPT' | 'EVIDENCE' | 'RESOLVE' };
export type DirectReceiptKind = DirectReceiptLookup['kind'];
export type ReceiptReadRequest =
  | { path: 'operationResults.get'; input: { kind: MallCartOperationKind; subjectId: number; key: string } }
  | { path: 'mall.proofReceipt' | 'mallAdmin.reviewReceipt'; input: { paymentId: number; key: string } }
  | { path: 'shipments.proofReceipt' | 'admin.shipments.proofReceipt'; input: { id: number; key: string } }
  | { path: 'admin.packages.updateReceipt'; input: { packageId: number; requestId: string } }
  | { path: 'admin.packages.claimHistory'; input: { packageId: number } }
  | { path: 'admin.warehouseExceptions.receipt'; input: { requestId: string } }
  | { path: 'admin.warehouseExceptions.get'; input: { id: number } };
export type ReceiptReader = (request: ReceiptReadRequest) => Promise<unknown>;
export type DirectReceiptResult = { state: 'unconfirmed' } | { state: 'confirmed'; subjectId: number; recordId: number; confirmedAt: string; operation?: MallCartOperationReceipt };
export const RECEIPT_INDEX_TTL = 86400000;
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const natural = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const kinds: Record<DirectReceiptKind, readonly string[]> = {
  mall_cart_add: ['COMMITTED'], mall_cart_update: ['COMMITTED'], mall_cart_remove: ['COMMITTED'],
  mall_proof: ['SUBMITTED'], mall_review: ['APPROVED', 'REJECTED'], shipment_proof: ['SUBMITTED'], admin_shipment_review: ['APPROVED', 'REJECTED'],
  admin_claim_update: ['UPDATE_CLAIM_PACKAGE'], admin_claim_review: ['APPROVE_CLAIM_REVIEW', 'REJECT_CLAIM_REVIEW'], admin_claim_assign: ['ASSIGN_PACKAGE_USER'],
  warehouse_exception: ['CREATE', 'COMMENT', 'HANDOFF', 'ACCEPT', 'EVIDENCE', 'RESOLVE'],
};
function record(v: unknown): Record<string, unknown> { return v && typeof v === 'object' ? v as Record<string, unknown> : {}; }
function iso(v: unknown): string | null { if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.toISOString() : null; return typeof v === 'string' && /^\d{4}-.*(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null; }
export function validDirectReceiptLookup(v: unknown): v is DirectReceiptLookup {
  const r = record(v), kind = r.kind as DirectReceiptKind;
  if (!Object.hasOwn(kinds, kind) || typeof r.key !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(r.key) || !kinds[kind].includes(String(r.action))) return false;
  if (kind.startsWith('admin_claim_') && r.key.length > 64) return false;
  if (kind === 'mall_cart_add' || kind === 'mall_cart_update' || kind === 'mall_cart_remove') {
    return positive(r.subjectId) && cartKeySubject(kind, r.key) === r.subjectId && r.paymentId === undefined && r.shipmentId === undefined && r.packageId === undefined;
  }
  const field = kind.startsWith('mall_') ? 'paymentId' : kind.includes('shipment') ? 'shipmentId' : kind.startsWith('admin_claim_') ? 'packageId' : 'caseId';
  return kind === 'warehouse_exception' && r.action === 'CREATE' ? r.caseId === undefined : positive(r[field]);
}
/** Allowlist projection, intentionally strips even accidental payload/proof/URLs. */
export function directReceiptLookupOnly(v: DirectReceiptLookup): DirectReceiptLookup {
  if (!validDirectReceiptLookup(v)) throw new Error('無法確認原操作，請查看紀錄。');
  const r = v as unknown as Record<string, unknown>, out: Record<string, unknown> = { kind: v.kind, key: v.key, action: v.action };
  const field = v.kind.startsWith('mall_cart_') ? 'subjectId' : v.kind.startsWith('mall_') ? 'paymentId' : v.kind.includes('shipment') ? 'shipmentId' : v.kind.startsWith('admin_claim_') ? 'packageId' : 'caseId';
  if (!(v.kind === 'warehouse_exception' && v.action === 'CREATE')) out[field] = r[field];
  return out as unknown as DirectReceiptLookup;
}
/** A still-unknown subject may not be replaced with another key OR action. */
export function receiptSubject(v: DirectReceiptLookup): string {
  const r = v as unknown as Record<string, unknown>;
  return `${v.kind}:${r.subjectId ?? r.paymentId ?? r.shipmentId ?? r.packageId ?? r.caseId ?? 'CREATE'}`;
}
export function sameReceiptLookup(a: DirectReceiptLookup, b: DirectReceiptLookup): boolean { return JSON.stringify(directReceiptLookupOnly(a)) === JSON.stringify(directReceiptLookupOnly(b)); }
/** Exact authenticated GETs only; current status/list visibility/HTTP200 is never this attempt's receipt. */
export async function readDirectReceipt(input: DirectReceiptLookup, actorId: number, read: ReceiptReader): Promise<DirectReceiptResult> {
  const v = directReceiptLookupOnly(input); if (!positive(actorId)) throw new Error('請重新登入後查看。');
  const unknown: DirectReceiptResult = { state: 'unconfirmed' };
  if ('subjectId' in v) {
    const expected = { actorId, action: v.action, kind: v.kind, subjectId: v.subjectId, key: v.key };
    const result = await read({ path: 'operationResults.get', input: { kind: v.kind, subjectId: v.subjectId, key: v.key } });
    return matchesCartOperationReceipt(result, expected) ? { state: 'confirmed', subjectId: v.subjectId, recordId: result.resourceIds[0], confirmedAt: result.confirmedAt, operation: result } : unknown;
  }
  if (v.kind === 'mall_proof' || v.kind === 'mall_review' || v.kind === 'shipment_proof' || v.kind === 'admin_shipment_review') {
    const mall = v.kind === 'mall_proof' || v.kind === 'mall_review';
    const subjectId = 'paymentId' in v ? v.paymentId : v.shipmentId;
    const request: ReceiptReadRequest = mall ? { path: v.kind === 'mall_proof' ? 'mall.proofReceipt' : 'mallAdmin.reviewReceipt', input: { paymentId: subjectId, key: v.key } } : { path: v.kind === 'shipment_proof' ? 'shipments.proofReceipt' : 'admin.shipments.proofReceipt', input: { id: subjectId, key: v.key } };
    const r = record(await read(request)), at = iso(r.confirmedAt);
    return r.state === 'confirmed' && positive(r.proofEventId) && r.eventType === v.action && at ? { state: 'confirmed', subjectId, recordId: r.proofEventId, confirmedAt: at } : unknown;
  }
  if (v.kind === 'admin_claim_update') {
    const r = record(await read({ path: 'admin.packages.updateReceipt', input: { packageId: v.packageId, requestId: v.key } })), at = iso(r.confirmedAt);
    return r.state === 'confirmed' && r.packageId === v.packageId && positive(r.revision) && positive(r.activityId) && at ? { state: 'confirmed', subjectId: v.packageId, recordId: r.activityId, confirmedAt: at } : unknown;
  }
  if (v.kind === 'admin_claim_review' || v.kind === 'admin_claim_assign') {
    const r = record(await read({ path: 'admin.packages.claimHistory', input: { packageId: v.packageId } }));
    if (r.packageId !== v.packageId || r.fullAudit !== true || !Array.isArray(r.events)) return unknown;
    for (const raw of r.events) {
      const e = record(raw); let d: Record<string, unknown>; try { d = record(JSON.parse(String(e.details))); } catch { continue; }
      const result = record(d.result), at = iso(e.createdAt);
      if (e.action === v.action && e.userId === actorId && e.targetId === String(v.packageId) && d.requestId === v.key && typeof d.requestHash === 'string' && /^[a-f0-9]{64}$/.test(d.requestHash) && result.packageId === v.packageId && positive(result.revision) && positive(e.id) && at && iso(result.committedAt) === at) return { state: 'confirmed', subjectId: v.packageId, recordId: e.id, confirmedAt: at };
    }
    return unknown;
  }
  const r = record(await read({ path: 'admin.warehouseExceptions.receipt', input: { requestId: v.key } }));
  if (r.state !== 'confirmed' || !positive(r.caseId) || !positive(r.id) || !natural(r.resultRevision) || !iso(r.createdAt) || (v.action !== 'CREATE' && r.caseId !== v.caseId)) return unknown;
  // Receipt is key-scoped but lacks action: verify exact original authorized event, not current case status.
  const detail = record(await read({ path: 'admin.warehouseExceptions.get', input: { id: r.caseId } }));
  if (record(detail.case).id !== r.caseId || !Array.isArray(detail.events)) return unknown;
  for (const raw of detail.events) {
    const e = record(raw); let d: Record<string, unknown>; try { d = record(JSON.parse(String(e.details))); } catch { continue; }
    const actionMatches = v.action === 'CREATE' ? e.eventType === 'OPENED' && d.created === true || e.eventType === 'COMMENT' && d.created === false && d.duplicateReport === true : e.eventType === v.action;
    if (actionMatches && e.id === r.id && e.caseId === r.caseId && e.actorUserId === actorId && e.clientRequestId === v.key && e.caseRevision === r.resultRevision && iso(e.createdAt) === iso(r.createdAt) && typeof e.requestHash === 'string' && /^[a-f0-9]{64}$/.test(e.requestHash)) return { state: 'confirmed', subjectId: r.caseId, recordId: r.id, confirmedAt: iso(r.createdAt)! };
  }
  return unknown;
}
export type ReceiptSubmitState = 'not_sent' | 'submitting' | 'succeeded' | 'rejected' | 'unknown' | 'checking';
/** No writer/payload callback. Mandatory durable preparation before dispatch. Resume means UNKNOWN and only explicit cold GET. */
export function createDirectReceiptController(input: DirectReceiptLookup, options: { actorId?: number; isCurrent: () => boolean; save: (lookup: DirectReceiptLookup) => boolean | Promise<boolean>; read: (lookup: DirectReceiptLookup) => Promise<DirectReceiptResult>; resumed?: boolean }) {
  const lookup = Object.freeze(directReceiptLookupOnly(input));
  if ('subjectId' in lookup && !positive(options.actorId)) throw new Error('請重新登入後查看原購物車操作。');
  let state: ReceiptSubmitState = options.resumed ? 'unknown' : 'not_sent', prepared = false, flight = false, alive = true, turn = 0;
  const current = () => alive && options.isCurrent();
  return {
    get state(): ReceiptSubmitState { return current() ? state : 'not_sent'; }, get lookup() { return { ...lookup }; },
    async prepare() { if (!current() || flight || state !== 'not_sent') return false; flight = true; const ticket = ++turn; try { prepared = await options.save({ ...lookup }); return current() && ticket === turn && prepared; } catch { prepared = false; return false; } finally { if (ticket === turn) flight = false; } },
    dispatch() { if (!current() || flight || !prepared || state !== 'not_sent') return false; state = 'submitting'; return true; },
    success(validBusinessEvidence: boolean) { if (current() && state === 'submitting') state = validBusinessEvidence ? 'succeeded' : 'unknown'; },
    fail(rejectedBeforeWrite = false) { if (current() && state === 'submitting') state = rejectedBeforeWrite ? 'rejected' : 'unknown'; },
    async confirm() {
      if (!current() || flight || state !== 'unknown') return null;
      flight = true; state = 'checking'; const ticket = ++turn;
      try {
        const r = await options.read({ ...lookup });
        if (!current() || ticket !== turn) return null;
        const basic = r?.state === 'confirmed' && positive(r.recordId) && positive(r.subjectId) && !!iso(r.confirmedAt);
        const exactCart = !('subjectId' in lookup) || r?.state === 'confirmed'
          && matchesCartOperationReceipt(r.operation, { actorId: options.actorId!, action: lookup.action, kind: lookup.kind, subjectId: lookup.subjectId, key: lookup.key })
          && r.subjectId === lookup.subjectId && r.recordId === r.operation.resourceIds[0]
          && iso(r.confirmedAt) === iso(r.operation.confirmedAt);
        state = basic && exactCart ? 'succeeded' : 'unknown';
        return r;
      } catch { if (current() && ticket === turn) state = 'unknown'; return null; }
      finally { if (ticket === turn) flight = false; }
    },
    invalidate() { alive = false; ++turn; prepared = false; flight = false; },
  };
}

export type LegacyReceiptLookup = { kind: 'package_create' | 'package_batch_create' | 'package_update' | 'package_claim_info' | 'mall_checkout' | 'shipment_create'; key: string; packageId?: number };
export type IndexedOperationLookup = LegacyReceiptLookup | DirectReceiptLookup;
export interface ReceiptIndexEntry { accountId: number; lookup: IndexedOperationLookup; expiresAt: number }
const legacyKinds = ['package_create', 'package_batch_create', 'package_update', 'package_claim_info', 'mall_checkout', 'shipment_create'];
export function validIndexedLookup(v: unknown): v is IndexedOperationLookup {
  if (validDirectReceiptLookup(v)) return true;
  const r = record(v);
  return legacyKinds.includes(String(r.kind)) && typeof r.key === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(r.key) && (r.packageId === undefined || positive(r.packageId)) && (r.kind !== 'package_claim_info' || r.key.length <= 64 && positive(r.packageId));
}
export function indexedLookupOnly(v: IndexedOperationLookup): IndexedOperationLookup {
  if (!validIndexedLookup(v)) throw new Error('原操作索引無法讀取。');
  return validDirectReceiptLookup(v) ? directReceiptLookupOnly(v) : { kind: v.kind, key: v.key, ...(v.packageId !== undefined ? { packageId: v.packageId } : {}) };
}
/** Compare every indexed identity field, never just the key or the visible business subject. */
export function sameIndexedLookup(a: IndexedOperationLookup, b: IndexedOperationLookup): boolean {
  return JSON.stringify(indexedLookupOnly(a)) === JSON.stringify(indexedLookupOnly(b));
}
/** Exact successful-attempt removal; other pending receipts and their original deadlines survive. */
export function removeReceiptIndex(rows: ReceiptIndexEntry[], input: IndexedOperationLookup): ReceiptIndexEntry[] {
  const lookup = indexedLookupOnly(input);
  return rows.filter(row => !sameIndexedLookup(row.lookup, lookup));
}
/** Old single-row envelopes remain readable; new rows retain that shape plus entries, all under the original key. */
export function parseReceiptIndex(raw: string | null, accountId: number, now: number): ReceiptIndexEntry[] {
  if (!positive(accountId) || !Number.isFinite(now)) throw new Error('原操作索引無法讀取。');
  if (raw === null) return [];
  const envelope = record(JSON.parse(raw));
  const rows: unknown[] = Array.isArray(envelope.entries) ? envelope.entries : [envelope];
  return rows.flatMap(value => {
    const r = record(value);
    if (!positive(r.accountId) || !Number.isFinite(r.expiresAt) || !validIndexedLookup(r.lookup)) throw new Error('原操作索引無法讀取。');
    if (r.accountId !== accountId) return [];
    const durableUnknown = r.lookup.kind === 'shipment_proof' || r.lookup.kind === 'mall_cart_add' || r.lookup.kind === 'mall_cart_update' || r.lookup.kind === 'mall_cart_remove';
    if (Number(r.expiresAt) > now + RECEIPT_INDEX_TTL) {
      if (durableUnknown) throw new Error('原操作索引期限無法確認。');
      return [];
    }
    if (Number(r.expiresAt) <= now && !durableUnknown) return [];
    return [{ accountId, lookup: indexedLookupOnly(r.lookup), expiresAt: Number(r.expiresAt) }];
  });
}
export function mergeReceiptIndex(rows: ReceiptIndexEntry[], accountId: number, input: IndexedOperationLookup, now: number): ReceiptIndexEntry[] | null {
  const lookup = indexedLookupOnly(input);
  const subject = (v: IndexedOperationLookup) => validDirectReceiptLookup(v) ? receiptSubject(v) : `${v.kind}:${v.packageId ?? v.key}`;
  const old = rows.find(r => subject(r.lookup) === subject(lookup));
  if (old && JSON.stringify(old.lookup) !== JSON.stringify(lookup)) return null;
  return [...rows.filter(r => subject(r.lookup) !== subject(lookup)), old ?? { accountId, lookup, expiresAt: now + RECEIPT_INDEX_TTL }];
}
export function encodeReceiptIndex(rows: ReceiptIndexEntry[]): string { return JSON.stringify({ ...(rows.at(-1) ?? {}), entries: rows }); }
