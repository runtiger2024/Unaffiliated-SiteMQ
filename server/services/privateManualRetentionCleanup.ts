import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { randomUUID } from 'node:crypto';
import { privacyReceiptInput, type PrivacyActor } from '../../shared/privateVerification';
import type { PrivateVerificationStore, PrivateVerificationService, PrivacyTransaction } from './privateVerification';
import type { PrivacyCrypto } from './privateVerificationKeyring';
import { requireRetainedPrivacyCrypto } from './privateVerificationContinuity';
import { sha256 } from './privateVerificationObjects';
export const manualRetentionCleanupInput = privacyReceiptInput.extend({ limit: z.number().int().min(1).max(25) }).strict();
export interface ManualRetentionCleanupResult { operationKey: string; state: 'STARTED'|'CONFIRMED'|'UNKNOWN'; deleted: number|null; failed: number|null; retryAllowed: false; schedulerInstalled: false; }
interface CleanupReceipt { id: string; ownerId: number; revision: 0; hash: string; result: ManualRetentionCleanupResult; }
/** Finite current-admin work only. The original RECEIPT kind is append-only:
 * commit an immutable STARTED receipt BEFORE provider I/O and INSERT a separate immutable
 * result afterward. Same-key replay only reads; UNKNOWN never reruns the batch. */
export function createManualPrivateRetentionCleanup(store: PrivateVerificationStore, service: Pick<PrivateVerificationService,'runCleanup'>, crypto: PrivacyCrypto, clock = () => new Date()) {
  const requireAdmin = (actor: PrivacyActor) => { if (actor.role !== 'ADMIN' || !Number.isSafeInteger(actor.id) || actor.id < 1) throw new TRPCError({code:'FORBIDDEN',message:'需要真正管理員權限'}); };
  const receiptId = (actor: PrivacyActor, key: string) => `manual_retention_${actor.id}_${sha256(key)}`;
  const hash = (limit: number) => crypto.bankToken('MANUAL_PRIVATE_RETENTION_REQUEST_V1', JSON.stringify({limit}));
  const matches = (stored: string, limit: number) => requireRetainedPrivacyCrypto(crypto).matchesBankToken(stored, 'MANUAL_PRIVATE_RETENTION_REQUEST_V1', JSON.stringify({limit}));
  async function transaction<T>(actor: PrivacyActor, work: (tx: PrivacyTransaction) => Promise<T>): Promise<T> {
    requireAdmin(actor);
    return store.transaction(async tx => { await tx.authenticate(actor); if (!await tx.schemaReady()) throw new TRPCError({code:'PRECONDITION_FAILED',message:'PRIVATE_VERIFICATION_SCHEMA_NOT_READY'}); return work(tx); });
  }
  const visible = (result: ManualRetentionCleanupResult): ManualRetentionCleanupResult => result.state === 'STARTED' ? {...result,state:'UNKNOWN'} : {...result};
  const unknown = (key: string): ManualRetentionCleanupResult => ({operationKey:key,state:'UNKNOWN',deleted:null,failed:null,retryAllowed:false,schedulerInstalled:false});
  return {
    async receipt(actor: PrivacyActor, raw: unknown): Promise<ManualRetentionCleanupResult|null> {
      const input = privacyReceiptInput.parse(raw), id = receiptId(actor,input.operationKey);
      return transaction(actor, async tx => {
        const result = await tx.get<CleanupReceipt>('RECEIPT',id+'_result');
        const start = await tx.get<CleanupReceipt>('RECEIPT',id);
        if (!start) { if (result) throw new TRPCError({code:'PRECONDITION_FAILED',message:'原清理收據待確認'}); return null; }
        if (start.ownerId !== actor.id || start.result.operationKey !== input.operationKey || result && (result.ownerId !== actor.id || result.hash !== start.hash || result.result.operationKey !== input.operationKey)) throw new TRPCError({code:'PRECONDITION_FAILED',message:'原清理收據待確認'});
        return visible((result??start).result);
      });
    },
    async run(actor: PrivacyActor, raw: unknown): Promise<ManualRetentionCleanupResult> {
      requireAdmin(actor); const input = manualRetentionCleanupInput.parse(raw);
      requireRetainedPrivacyCrypto(crypto);
      const id = receiptId(actor,input.operationKey);
      const claim = await transaction(actor, async tx => {
        const previous = await tx.get<CleanupReceipt>('RECEIPT',id);
        const result = await tx.get<CleanupReceipt>('RECEIPT',id+'_result');
        if (previous) {
          if (previous.ownerId !== actor.id || !matches(previous.hash,input.limit) || previous.result.operationKey !== input.operationKey || result && (result.ownerId !== actor.id || result.hash !== previous.hash || result.result.operationKey !== input.operationKey)) throw new TRPCError({code:'CONFLICT',message:'清理操作識別已使用於其他範圍'});
          return {claimed:false,row:result??previous};
        }
        if (result) throw new TRPCError({code:'PRECONDITION_FAILED',message:'原清理收據待確認'});
        const row:CleanupReceipt = {id,ownerId:actor.id,revision:0,hash:hash(input.limit),result:{operationKey:input.operationKey,state:'STARTED',deleted:null,failed:null,retryAllowed:false,schedulerInstalled:false}};
        await tx.save({id,ownerId:actor.id,kind:'RECEIPT',revision:0,value:row},null);
        await tx.audit({id:randomUUID(),actorId:actor.id,ownerId:actor.id,action:'MANUAL_RETENTION_STARTED',targetId:id,reason:`maximum_documents_${input.limit}`,at:clock().toISOString()});
        return {claimed:true,row};
      });
      if (!claim.claimed) return visible(claim.row.result);
      let result: ManualRetentionCleanupResult;
      try {
        const counts = await service.runCleanup({limit:input.limit});
        if (![counts.deleted,counts.failed].every(n=>Number.isSafeInteger(n)&&n>=0) || counts.deleted+counts.failed>input.limit) throw new Error('PRIVATE_CLEANUP_RESULT_INVALID');
        result = {operationKey:input.operationKey,state:counts.failed?'UNKNOWN':'CONFIRMED',deleted:counts.deleted,failed:counts.failed,retryAllowed:false,schedulerInstalled:false};
      } catch { result = unknown(input.operationKey); }
      try {
        return await transaction(actor, async tx => {
          const start = await tx.get<CleanupReceipt>('RECEIPT',id);
          const priorResult = await tx.get<CleanupReceipt>('RECEIPT',id+'_result');
          if (!start || start.ownerId !== actor.id || start.revision !== 0 || start.result.state !== 'STARTED' || start.result.operationKey !== input.operationKey || !matches(start.hash,input.limit)) throw new Error('PRIVATE_CLEANUP_RECEIPT_CHANGED');
          if (priorResult) { if (priorResult.hash !== start.hash || priorResult.ownerId !== actor.id) throw new Error('PRIVATE_CLEANUP_RECEIPT_CHANGED'); return visible(priorResult.result); }
          const finalRow:CleanupReceipt = {id:id+'_result',ownerId:actor.id,revision:0,hash:start.hash,result};
          await tx.save({id:finalRow.id,ownerId:actor.id,kind:'RECEIPT',revision:0,value:finalRow},null);
          await tx.audit({id:randomUUID(),actorId:actor.id,ownerId:actor.id,action:`MANUAL_RETENTION_${result.state}`,targetId:id,reason:null,at:clock().toISOString()});
          return result;
        });
      } catch { return unknown(input.operationKey); }
    },
  };
}
export type ManualPrivateRetentionCleanup = ReturnType<typeof createManualPrivateRetentionCleanup>;
