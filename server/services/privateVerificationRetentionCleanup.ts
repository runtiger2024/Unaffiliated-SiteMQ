import { randomUUID } from 'node:crypto';
import type { PrivateVerificationStore, PrivacyTransaction, PrivateDocument } from './privateVerification';
import type { PrivateObjectAdapter } from './privateVerificationObjects';

export interface PrivateCleanupIntent {
  id: string; ownerId: number; revision: number; objectKey: string; deleteAfter: string;
  attempts: number; lastFailureAt: string | null;
  /** Additive DTO fields in existing OUTBOX; no SQL/schema migration. Legacy rows are PENDING. */
  cleanupState?: 'PENDING' | 'DELETE_UNKNOWN' | 'DELETE_CONFIRMED';
  nextAttemptAt?: string;
  uploadClosed?: true;
}
const time = (at: string): number => { const n = Date.parse(at); if (!Number.isFinite(n)) throw new Error('PRIVATE_CLEANUP_DEADLINE_UNKNOWN'); return n; };
function binding(intent: Pick<PrivateCleanupIntent, 'id' | 'ownerId' | 'objectKey'>): Record<string, string> {
  const key = /^private-verification\/([1-9]\d*)\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/.exec(intent.objectKey);
  if (!key || Number(key[1]) !== intent.ownerId || key[3] !== intent.id || !Number.isSafeInteger(intent.ownerId)) throw new Error('PRIVATE_CLEANUP_OBJECT_BINDING_INVALID');
  return { owner: key[1], application: key[2], document: key[3] };
}
function documentMetadata(doc: PrivateDocument): Record<string, string> {
  const metadata = binding({ id: doc.id, ownerId: doc.ownerId, objectKey: doc.providerObjectKey });
  if (metadata.application !== doc.applicationId || doc.documentId !== doc.id || !/^[a-f0-9]{64}$/.test(doc.sha256) || !['ID_FRONT', 'ID_BACK', 'BANK_PROOF'].includes(doc.slot)) throw new Error('PRIVATE_CLEANUP_DOCUMENT_BINDING_INVALID');
  return { ...metadata, slot: doc.slot, sha256: doc.sha256, purpose: doc.slot === 'BANK_PROOF' ? 'OWN_BANK' : 'IDENTITY', 'key-version': doc.keyVersion };
}
async function saveIntent(tx: PrivacyTransaction, intent: PrivateCleanupIntent, previous: number | null): Promise<void> {
  await tx.save({ id: intent.id, ownerId: intent.ownerId, kind: 'OUTBOX', revision: intent.revision, value: intent }, previous);
}
/** Call in original upload metadata transaction BEFORE saving DOCUMENT/removing OUTBOX.
 * A delayed PUT cannot make deleted metadata live again. Missing intent is not proof of a successful upload. */
export async function assertPrivateUploadIntentCurrent(tx: PrivacyTransaction, input: { documentId: string; ownerId: number; objectKey: string }, at: Date = new Date()): Promise<void> {
  const intent = await tx.get<PrivateCleanupIntent>('OUTBOX', input.documentId);
  if (!intent || intent.ownerId !== input.ownerId || intent.objectKey !== input.objectKey ||
      intent.uploadClosed === true || (intent.cleanupState ?? 'PENDING') !== 'PENDING') throw new Error('PRIVATE_UPLOAD_CLEANUP_FENCE_RESULT_UNKNOWN');
  // Cleanup can only touch expired intents. This independent deadline also fences a process crash
  // after remote DELETE but before tombstone commit; original PENDING alone must not allow revival.
  if (!Number.isFinite(at.getTime()) || time(intent.deleteAfter) <= at.getTime()) throw new Error('PRIVATE_UPLOAD_CLEANUP_FENCE_RESULT_UNKNOWN');
  binding(intent);
}
/** Explicit finite work only. Rechecks original binding/retention inside the original private-store lock.
 * UNKNOWN first HEADs the SAME key; PRESENT is delayed, never blindly DELETEd in reconciliation.
 * Confirmed orphan tombstones remain durable and are rechecked daily to catch delayed original PUTs.
 * No financial/tax/application/token/audit removal, no new object keys, no auto scheduler. */
export function createPrivateVerificationRetentionCleanup(dependencies: { store: PrivateVerificationStore; objects: PrivateObjectAdapter; clock?: () => Date }) {
  const { store, objects } = dependencies;
  const now = () => dependencies.clock?.() ?? new Date();
  const audit = async (tx: PrivacyTransaction, intent: Pick<PrivateCleanupIntent, 'id' | 'ownerId'>, action: string) =>
    tx.audit({ id: randomUUID(), actorId: 0, ownerId: intent.ownerId, action, targetId: intent.id, reason: 'private retention/original object reconciliation', at: now().toISOString() });
  const delay = (attempts: number) => new Date(now().getTime() + Math.min(86400000, 60000 * 2 ** Math.min(attempts, 10))).toISOString();
  return {
    async runCleanup(input: { limit: number }) {
      if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100) throw new Error('PRIVATE_CLEANUP_BATCH_INVALID');
      if (!objects.inspect) throw new Error('PRIVATE_CLEANUP_INSPECT_NOT_CONFIGURED');
      await objects.assertPrivate();
      if (objects.readiness().length) throw new Error('PRIVATE_CLEANUP_POLICY_UNVERIFIED');
      const candidates = await store.transaction(async tx => {
        if (!await tx.schemaReady()) throw new Error('PRIVATE_CLEANUP_SCHEMA_UNAVAILABLE');
        const intents = await tx.list<PrivateCleanupIntent>('OUTBOX');
        const docs = await tx.list<PrivateDocument>('DOCUMENT');
        const due = new Map<string, { id: string; deadline: number }>();
        for (const intent of intents) {
          const deadline = Math.max(time(intent.deleteAfter), intent.nextAttemptAt ? time(intent.nextAttemptAt) : 0);
          if (deadline <= now().getTime()) due.set(intent.id, { id: intent.id, deadline });
        }
        for (const doc of docs) {
          const deadline = time(doc.retentionUntil);
          if (doc.status !== 'DELETED' && deadline <= now().getTime() && !due.has(doc.id)) due.set(doc.id, { id: doc.id, deadline });
        }
        return Array.from(due.values()).sort((a, b) => a.deadline - b.deadline || a.id.localeCompare(b.id)).slice(0, input.limit);
      });
      let deleted = 0, failed = 0;
      for (const candidate of candidates) {
        try {
          const outcome = await store.transaction(async tx => {
            if (!await tx.schemaReady()) throw new Error('PRIVATE_CLEANUP_SCHEMA_UNAVAILABLE');
            const doc = await tx.get<PrivateDocument>('DOCUMENT', candidate.id);
            let intent = await tx.get<PrivateCleanupIntent>('OUTBOX', candidate.id);
            if (intent && (time(intent.deleteAfter) > now().getTime() || intent.nextAttemptAt && time(intent.nextAttemptAt) > now().getTime())) return 'SKIPPED';
            if (doc && doc.status !== 'DELETED' && time(doc.retentionUntil) > now().getTime()) return 'SKIPPED';
            if (!doc && !intent || doc?.status === 'DELETED' && !intent) return 'SKIPPED';
            if (doc && intent && (doc.ownerId !== intent.ownerId || doc.providerObjectKey !== intent.objectKey)) throw new Error('PRIVATE_CLEANUP_BINDING_CONFLICT');
            const metadata = doc ? documentMetadata(doc) : binding(intent!);
            const key = doc?.providerObjectKey ?? intent!.objectKey;
            // Persist original cleanup intent before provider I/O (existing store transaction holds global private lock).
            if (!intent) {
              intent = { id: doc!.id, ownerId: doc!.ownerId, revision: 0, objectKey: key, deleteAfter: doc!.retentionUntil, attempts: 0, lastFailureAt: null, cleanupState: 'PENDING' };
              await saveIntent(tx, intent, null);
            }
            const observed = await objects.inspect!(key, metadata);
            if (observed.state === 'UNKNOWN') throw new Error('PRIVATE_CLEANUP_HEAD_UNKNOWN');
            if (observed.state === 'PRESENT' && ['DELETE_UNKNOWN', 'DELETE_CONFIRMED'].includes(intent.cleanupState ?? 'PENDING')) {
              const previous = intent.revision;
              intent = { ...intent, revision: previous + 1, uploadClosed: true, cleanupState: 'PENDING', attempts: intent.attempts + 1, nextAttemptAt: delay(intent.attempts + 1) };
              await saveIntent(tx, intent, previous);
              await audit(tx, intent, 'PRIVATE_CLEANUP_RECONCILED_PRESENT_DELETE_DELAYED');
              return 'FAILED';
            }
            if (observed.state === 'PRESENT') {
              await audit(tx, intent, 'PRIVATE_CLEANUP_DELETE_ORIGINAL_KEY');
              await objects.delete(key);
              if ((await objects.inspect!(key, metadata)).state !== 'ABSENT') throw new Error('PRIVATE_CLEANUP_DELETE_RESULT_UNKNOWN');
            }
            if (doc && doc.status !== 'DELETED') {
              const previous = doc.revision;
              const tombstone = { ...doc, status: 'DELETED' as const, revision: previous + 1 };
              await tx.save({ id: doc.id, ownerId: doc.ownerId, kind: 'DOCUMENT', revision: tombstone.revision, value: tombstone }, previous);
            }
            const previous = intent.revision, alreadyConfirmed = intent.cleanupState === 'DELETE_CONFIRMED';
            intent = { ...intent, revision: previous + 1, uploadClosed: true, cleanupState: 'DELETE_CONFIRMED', nextAttemptAt: new Date(now().getTime() + 86400000).toISOString() };
            await saveIntent(tx, intent, previous);
            await audit(tx, intent, observed.state === 'ABSENT' ? 'PRIVATE_CLEANUP_ORIGINAL_ABSENT_CONFIRMED' : 'PRIVATE_CLEANUP_DELETE_ABSENT_CONFIRMED');
            return alreadyConfirmed ? 'SKIPPED' : 'DELETED';
          });
          if (outcome === 'DELETED') deleted++;
          if (outcome === 'FAILED') failed++;
        } catch {
          failed++;
          // If provider or commit was ambiguous, query original key on later run. Never create a new upload.
          try { await store.transaction(async tx => {
            if (!await tx.schemaReady()) throw new Error('PRIVATE_CLEANUP_SCHEMA_UNAVAILABLE');
            const doc = await tx.get<PrivateDocument>('DOCUMENT', candidate.id);
            const old = await tx.get<PrivateCleanupIntent>('OUTBOX', candidate.id);
            if (!doc && !old) return;
            // Never turn a live/review-extended document into orphan cleanup after a failed stale attempt.
            if (doc && doc.status !== 'DELETED' && time(doc.retentionUntil) > now().getTime()) return;
            const base = old ?? { id: doc!.id, ownerId: doc!.ownerId, revision: 0, objectKey: doc!.providerObjectKey, deleteAfter: doc!.retentionUntil, attempts: 0, lastFailureAt: null };
            binding(base);
            const next = { ...base, revision: old ? old.revision + 1 : 0, uploadClosed: true as const, cleanupState: 'DELETE_UNKNOWN' as const, attempts: base.attempts + 1, lastFailureAt: now().toISOString(), nextAttemptAt: delay(base.attempts + 1) };
            await saveIntent(tx, next, old?.revision ?? null);
            await audit(tx, next, 'PRIVATE_CLEANUP_PROVIDER_OR_COMMIT_UNKNOWN');
          }); } catch { /* existing original intent/doc remains durable; report failed, never fake completion */ }
        }
      }
      return { deleted, failed, schedulerInstalled: false as const };
    },
  };
}
