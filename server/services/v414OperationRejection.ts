import { TRPCError } from '@trpc/server';
import { parseV414OperationRejection, validV414OperationIdentity, type V414OperationIdentity, type V414OperationRejection, type V414RejectionCode } from '../../shared/v414OperationRejection';

/** Internal sentinel only. Throw from a known new-operation guard; wrap ONLY after
 * the enclosing transaction has acknowledged rollback. Never wrap opaque errors,
 * committed-key conflicts, read/pricing failures or uncertain commit outcomes. */
export class V414NewOperationGuardRejected extends Error {
  readonly identity: Readonly<V414OperationIdentity>;
  constructor(identity: V414OperationIdentity, readonly rejectionCode: V414RejectionCode, message: string) {
    super(message);
    if (!validV414OperationIdentity(identity)) throw new Error('Invalid operation identity');
    this.name = 'V414NewOperationGuardRejected';
    this.identity = Object.freeze({ actorId: identity.actorId, kind: identity.kind, subjectId: identity.subjectId, key: identity.key });
  }
}

export class V414OperationRejectedBeforeWrite extends TRPCError {
  readonly operationRejection: Readonly<V414OperationRejection>;
  constructor(guard: V414NewOperationGuardRejected) {
    if (!(guard instanceof V414NewOperationGuardRejected)) throw new Error('A controlled guard rejection is required');
    super({ code: 'PRECONDITION_FAILED', message: guard.message });
    const envelope = parseV414OperationRejection({ ...guard.identity, state: 'rejected_before_write', sideEffects: 'none', code: guard.rejectionCode });
    if (!envelope) throw new Error('Invalid operation rejection');
    this.operationRejection = Object.freeze(envelope);
  }
}

/** Allowlist only known instances; not arbitrary objects/cause payloads. */
export function trustedV414OperationRejection(error: unknown): V414OperationRejection | null {
  return error instanceof V414OperationRejectedBeforeWrite ? parseV414OperationRejection(error.operationRejection) : null;
}
