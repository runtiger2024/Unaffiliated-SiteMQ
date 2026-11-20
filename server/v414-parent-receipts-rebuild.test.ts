import { describe, expect, it, vi } from 'vitest';
import { cartOperationIdentitySchema, type MallCartOperationReceipt } from '../shared/mall';
import { createDirectReceiptController, directReceiptLookupOnly, encodeReceiptIndex, mergeReceiptIndex, parseReceiptIndex, readDirectReceipt, receiptSubject, removeReceiptIndex, validDirectReceiptLookup, type DirectReceiptLookup } from '../client/src/lib/v402W0/receiptLookup';

const lookup = { kind: 'mall_cart_add', subjectId: 12, action: 'COMMITTED', key: 'v414_add_12_localtest' } as const;
const at = '2026-11-20T12:00:00.000Z';
const operation: MallCartOperationReceipt = { ...lookup, actorId: 5, state: 'confirmed', resourceType: 'mall_cart', resourceIds: [99], confirmedAt: at };
const row = { accountId: 5, lookup, expiresAt: 86400000 };

describe('V414 exact cart direct lookup integration', () => {
  it('projects lookup-only fields and uses subject, not payment', () => {
    expect(directReceiptLookupOnly({ ...lookup, payload: 'never persist' } as any)).toEqual(lookup);
    expect(receiptSubject(lookup)).toBe('mall_cart_add:12');
    expect(validDirectReceiptLookup({ ...lookup, paymentId: 12 })).toBe(false);
  });
  it.each([
    { subjectId: 13 }, { action: 'SUBMITTED' }, { key: 'v414_remove_12_localtest' },
    { kind: 'mall_cart_update' }, { subjectId: 0 }, { subjectId: 1.5 }, { subjectId: 2147483648 },
  ])('rejects invalid identity %j', change => expect(validDirectReceiptLookup({ ...lookup, ...change })).toBe(false));
  it('reads only the exact original operation endpoint', async () => {
    const read = vi.fn(async () => operation);
    const result = await readDirectReceipt(lookup, 5, read);
    expect(read).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledWith({ path: 'operationResults.get', input: { kind: lookup.kind, subjectId: 12, key: lookup.key } });
    expect(result).toEqual({ state: 'confirmed', subjectId: 12, recordId: 99, confirmedAt: at, operation });
  });
  it.each([
    { actorId: 6 }, { subjectId: 13 }, { key: 'v414_add_12_otherkey' }, { kind: 'mall_cart_remove' },
    { action: 'SUBMITTED' }, { state: 'unconfirmed' }, { resourceType: 'mall_order' },
    { resourceIds: [] }, { resourceIds: [99, 100] }, { confirmedAt: 'yesterday' },
  ])('never confirms a foreign or malformed receipt %j', async change => {
    expect(await readDirectReceipt(lookup, 5, async () => ({ ...operation, ...change }))).toEqual({ state: 'unconfirmed' });
  });
  it('does not treat current cart data or generic HTTP success as evidence', async () => {
    expect(await readDirectReceipt(lookup, 5, async () => ({ items: [{ id: 99 }], status: 200 }))).toEqual({ state: 'unconfirmed' });
  });
  it('binds controller reconciliation to the actor and full original operation', async () => {
    const controller = createDirectReceiptController(lookup, { actorId: 5, isCurrent: () => true, save: () => true,
      read: async () => ({ state: 'confirmed', subjectId: 12, recordId: 99, confirmedAt: at, operation: { ...operation, actorId: 6 } }), resumed: true });
    await controller.confirm(); expect(controller.state).toBe('unknown'); expect(controller.dispatch()).toBe(false);
  });
  it('rejects a generic confirmed object at the controller too', async () => {
    const controller = createDirectReceiptController(lookup, { actorId: 5, isCurrent: () => true, save: () => true,
      read: async () => ({ state: 'confirmed', subjectId: 12, recordId: 99, confirmedAt: at }), resumed: true });
    await controller.confirm(); expect(controller.state).toBe('unknown');
  });
  it('accepts an exact full receipt with no mutation callback', async () => {
    const read = vi.fn(async () => ({ state: 'confirmed' as const, subjectId: 12, recordId: 99, confirmedAt: at, operation }));
    const controller = createDirectReceiptController(lookup, { actorId: 5, isCurrent: () => true, save: () => true, read, resumed: true });
    await controller.confirm(); expect(controller.state).toBe('succeeded'); expect(controller.dispatch()).toBe(false); expect(read).toHaveBeenCalledOnce();
  });
  it('requires a known actor before constructing a cart controller', () => {
    expect(() => createDirectReceiptController(lookup, { isCurrent: () => true, save: () => true, read: async () => ({ state: 'unconfirmed' }) })).toThrow();
  });
});

describe('V414 durable unknown indexes', () => {
  it('keeps an expired cart index and blocks replacement key without extending deadline', () => {
    const rows = parseReceiptIndex(encodeReceiptIndex([row]), 5, 86400001);
    expect(rows).toEqual([row]);
    expect(mergeReceiptIndex(rows, 5, { ...lookup, key: 'v414_add_12_otherkey' }, 86400001)).toBeNull();
    expect(mergeReceiptIndex(rows, 5, lookup, 86400001)?.[0].expiresAt).toBe(row.expiresAt);
  });
  it.each(['mall_cart_add', 'mall_cart_update', 'mall_cart_remove'] as const)('retains expired %s', kind => {
    const action = kind.slice('mall_cart_'.length);
    const next = { ...lookup, kind, key: `v414_${action}_12_localtest` };
    expect(cartOperationIdentitySchema.safeParse({ ...next, actorId: 5 }).success).toBe(true);
    expect(parseReceiptIndex(encodeReceiptIndex([{ ...row, lookup: next }]), 5, 86400001)).toHaveLength(1);
  });
  it('keeps expired shipment proof unknown too', () => {
    const proof: DirectReceiptLookup = { kind: 'shipment_proof', shipmentId: 7, action: 'SUBMITTED', key: 'local_proof_0007' };
    expect(parseReceiptIndex(encodeReceiptIndex([{ ...row, lookup: proof }]), 5, 86400001)[0].lookup).toEqual(proof);
  });
  it('does exact successful cleanup without deleting another kind/key', () => {
    const other = { ...row, lookup: { ...lookup, subjectId: 13, key: 'v414_add_13_localtest' } };
    const proof = { ...row, lookup: { kind: 'shipment_proof', shipmentId: 7, action: 'SUBMITTED', key: 'local_proof_0007' } as const };
    expect(removeReceiptIndex([row, other, proof], lookup)).toEqual([other, proof]);
  });
  it('unreadable or inconsistent durable storage fails closed', () => {
    expect(() => parseReceiptIndex('not JSON', 5, 0)).toThrow();
    expect(() => parseReceiptIndex(encodeReceiptIndex([{ ...row, expiresAt: 86400001 }]), 5, 0)).toThrow();
    expect(() => parseReceiptIndex(encodeReceiptIndex([{ ...row, lookup: { ...lookup, subjectId: 13 } }]), 5, 0)).toThrow();
  });
  it('does not surface another account index', () => expect(parseReceiptIndex(encodeReceiptIndex([row]), 6, 86400001)).toEqual([]));
});
