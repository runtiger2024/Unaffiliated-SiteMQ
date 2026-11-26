import { beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ freight: null as any, saved: null as any, record: vi.fn() }));
vi.mock('./services/transportProtectionCandidateStore', () => ({ protectionCandidateTransaction: async () => ({ readState: async () => ({ selections: [m.saved] }) }) }));
vi.mock('./services/transportProtectionCandidate', () => ({ recordProtectionFinancialEvent: (...args: unknown[]) => m.record(...args), protectionServiceLine: vi.fn() }));
vi.mock('./services/transportProtectionFreightSnapshot', () => ({ protectionFreightFromOriginalShipment: () => m.freight }));
import { captureOriginalProtectionPayment } from './services/transportProtectionOriginalBridge';
const at = new Date('2026-11-25T12:00:00.000Z');
const row = { id: 1, userId: 11, breakdownJson: { transportProtectionCandidateSelectionId: 'selection_1', packingVerification: { confirmedRevision: 3 } } } as any;
const freight = () => ({ shipmentId: 'shipment_1', ownerId: 11, quoteRevision: 3, sourceEventId: 'packing_1', currency: 'TWD', status: 'CONFIRMED', units: [{ unitId: 'A', primaryFreightCents: 200, pointsDiscountCents: 50, cashFreightCents: 150 }, { unitId: 'B', primaryFreightCents: 300, pointsDiscountCents: 50, cashFreightCents: 250 }] });
function tx() {
 let index = 0;
 const entries = [{ id: 1, relatedId: 1, relatedType: 'shipment', userId: 11, status: 'paid', paymentDate: at }, { id: 2, shipmentId: 1, eventType: 'APPROVED', createdAt: at }];
 return { execute: async () => ({ rows: [{ id: 1 }] }), select: () => ({ from: () => ({ where: () => { const p = Promise.resolve([entries[index++]]); return Object.assign(p, { for: () => p }); } }) }) } as any;
}
beforeEach(() => {
 m.freight = freight();
 // Simulate PostgreSQL JSONB object key reordering, including nested unit objects.
 m.saved = { id: 'selection_1', ownerId: 11, shipmentId: 'shipment_1', freight: { units: m.freight.units.map((u: any) => ({ cashFreightCents: u.cashFreightCents, pointsDiscountCents: u.pointsDiscountCents, primaryFreightCents: u.primaryFreightCents, unitId: u.unitId })), status: 'CONFIRMED', currency: 'TWD', sourceEventId: 'packing_1', quoteRevision: 3, ownerId: 11, shipmentId: 'shipment_1' } };
 m.record.mockReset(); m.record.mockResolvedValue({ state: 'CONFIRMED' });
});
describe('10 final original protection snapshot regression (synthetic unit, not PostgreSQL)', () => {
 it('accepts identical values with reordered object keys and records original evidence', async () => {
  expect(JSON.stringify(m.freight)).not.toBe(JSON.stringify(m.saved.freight));
  expect(await captureOriginalProtectionPayment(tx(), row, 1, 2)).toEqual({ state: 'CONFIRMED' });
  const evidence = await m.record.mock.calls[0][2].resolve();
  expect(evidence.units).toEqual([{ unitId: 'A', cashCents: 150 }, { unitId: 'B', cashCents: 250 }]);
  expect(evidence.causeId).toBe('payment_1');
 });
 it.each(['ownerId', 'shipmentId', 'quoteRevision', 'sourceEventId', 'currency', 'status'])('rejects changed immutable %s', async field => {
  (m.freight as any)[field] = field === 'ownerId' || field === 'quoteRevision' ? 999 : 'changed';
  await expect(captureOriginalProtectionPayment(tx(), row, 1, 2)).rejects.toThrow('PROTECTION_ORIGINAL_FREIGHT_CHANGED');
  expect(m.record).not.toHaveBeenCalled();
 });
 it.each(['primaryFreightCents', 'pointsDiscountCents', 'cashFreightCents', 'unitId'])('rejects changed unit %s', async field => {
  (m.freight.units[0] as any)[field] = field === 'unitId' ? 'other_unit' : 999;
  await expect(captureOriginalProtectionPayment(tx(), row, 1, 2)).rejects.toThrow('PROTECTION_ORIGINAL_FREIGHT_CHANGED');
  expect(m.record).not.toHaveBeenCalled();
 });
 it('rejects a reordered unit array, not merely sorted monetary values', async () => {
  m.freight.units.reverse();
  await expect(captureOriginalProtectionPayment(tx(), row, 1, 2)).rejects.toThrow('PROTECTION_ORIGINAL_FREIGHT_CHANGED');
 });
 it('rejects type coercion, extra keys, missing keys and missing source', async () => {
  for (const value of [{ ...freight(), quoteRevision: '3' }, { ...freight(), extra: true }, (() => { const f: any = freight(); delete f.sourceEventId; return f; })(), null]) {
   m.freight = value;
   await expect(captureOriginalProtectionPayment(tx(), row, 1, 2)).rejects.toThrow('PROTECTION_ORIGINAL_FREIGHT_CHANGED');
  }
  expect(m.record).not.toHaveBeenCalled();
 });
});
