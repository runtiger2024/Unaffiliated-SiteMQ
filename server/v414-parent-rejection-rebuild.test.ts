import { describe, it, expect } from 'vitest';
import { TRPCError } from '@trpc/server';
import { matchesV414OperationRejection, parseV414OperationRejection, validV414OperationIdentity } from '../shared/v414OperationRejection';
import { V414NewOperationGuardRejected, V414OperationRejectedBeforeWrite, trustedV414OperationRejection } from './services/v414OperationRejection';

const identity = { actorId: 12, kind: 'shipment_proof' as const, subjectId: 20, key: 'v414_test_original_1234' };
const envelope = { ...identity, state: 'rejected_before_write', sideEffects: 'none', code: 'PROOF_NOT_ELIGIBLE' };
describe('V414 bound rejection evidence', () => {
  it('projects only explicit allowlisted fields', () => {
    expect(parseV414OperationRejection({ ...envelope, photoUrl: 'never-return', payload: { secret: true } })).toEqual(envelope);
    expect(matchesV414OperationRejection(envelope, identity)).toBe(true);
  });
  for (const [field, value] of [['actorId', 13], ['subjectId', 21], ['kind', 'mall_cart_add'], ['key', 'another_original_key']]) {
    it(`cannot unlock wrong ${field}`, () => expect(matchesV414OperationRejection({ ...envelope, [field]: value }, identity)).toBe(false));
  }
  for (const [field, value] of [['actorId', 0], ['subjectId', -1], ['kind', 'mall_checkout'], ['key', 'short'], ['state', 'unknown'], ['sideEffects', 'maybe'], ['code', 'DATABASE_ERROR']]) {
    it(`rejects untrusted ${field}`, () => expect(parseV414OperationRejection({ ...envelope, [field]: value })).toBeNull());
  }
  it('does not infer evidence from 400/409/412/500 or error message', () => {
    for (const status of [400,409,412,500]) expect(trustedV414OperationRejection({ status, operationRejection: envelope })).toBeNull();
    expect(trustedV414OperationRejection(new TRPCError({ code: 'PRECONDITION_FAILED', message: 'not sent', cause: envelope }))).toBeNull();
  });
  it('requires a controlled marker rather than arbitrary error', () => {
    expect(() => new V414OperationRejectedBeforeWrite(new Error('opaque') as V414NewOperationGuardRejected)).toThrow();
    const guard = new V414NewOperationGuardRejected(identity, 'PROOF_NOT_ELIGIBLE', '請重新確認付款狀態。');
    expect(trustedV414OperationRejection(guard)).toBeNull();
    const rollbackConfirmedError = new V414OperationRejectedBeforeWrite(guard);
    expect(trustedV414OperationRejection(rollbackConfirmedError)).toEqual(envelope);
    expect(rollbackConfirmedError.code).toBe('PRECONDITION_FAILED');
  });
  it('freezes copied identity, not caller mutable identity', () => {
    const mutable = { ...identity };
    const guard = new V414NewOperationGuardRejected(mutable, 'PROOF_NOT_ELIGIBLE', '不能送出');
    mutable.actorId = 99;
    expect(guard.identity.actorId).toBe(identity.actorId);
    expect(Object.isFrozen(guard.identity)).toBe(true);
    expect(Object.isFrozen(new V414OperationRejectedBeforeWrite(guard).operationRejection)).toBe(true);
  });
  it('requires current expected identity as well as valid rejection', () => {
    expect(validV414OperationIdentity({ ...identity, actorId: 0 })).toBe(false);
    expect(matchesV414OperationRejection(envelope, { ...identity, actorId: 0 })).toBe(false);
  });
});
