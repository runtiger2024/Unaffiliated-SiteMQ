/** A trusted server proves a NEW operation was rejected before a business write.
 * HTTP codes/messages alone are never this evidence. */
export const V414_OPERATION_KINDS = ['mall_cart_add', 'mall_cart_update', 'mall_cart_remove', 'shipment_proof'] as const;
export type V414OperationKind = typeof V414_OPERATION_KINDS[number];
export interface V414OperationIdentity {
  actorId: number;
  kind: V414OperationKind;
  subjectId: number;
  key: string;
}
export const V414_REJECTION_CODES = ['MALL_DISABLED', 'ITEM_UNAVAILABLE', 'CART_CHANGED', 'INVALID_INPUT', 'PROOF_NOT_ELIGIBLE', 'STALE_REVISION', 'ALREADY_SUBMITTED'] as const;
export type V414RejectionCode = typeof V414_REJECTION_CODES[number];
export interface V414OperationRejection extends V414OperationIdentity {
  state: 'rejected_before_write';
  sideEffects: 'none';
  code: V414RejectionCode;
}
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
export function validV414OperationIdentity(value: unknown): value is V414OperationIdentity {
  const row = object(value);
  return !!row && positive(row.actorId) && positive(row.subjectId) && V414_OPERATION_KINDS.includes(row.kind as V414OperationKind) && typeof row.key === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(row.key);
}
export function parseV414OperationRejection(value: unknown): V414OperationRejection | null {
  const row = object(value);
  if (!row || !validV414OperationIdentity(row) || row.state !== 'rejected_before_write' || row.sideEffects !== 'none' || !V414_REJECTION_CODES.includes(row.code as V414RejectionCode)) return null;
  return { actorId: row.actorId, kind: row.kind, subjectId: row.subjectId, key: row.key, state: 'rejected_before_write', sideEffects: 'none', code: row.code as V414RejectionCode };
}
/** The caller supplies the identity durably saved BEFORE dispatch, not error fields. */
export function matchesV414OperationRejection(value: unknown, expected: V414OperationIdentity): boolean {
  const row = parseV414OperationRejection(value);
  return validV414OperationIdentity(expected) && !!row && row.actorId === expected.actorId && row.kind === expected.kind && row.subjectId === expected.subjectId && row.key === expected.key;
}
