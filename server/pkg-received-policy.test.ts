import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { isShippablePackageStatus, normalizePackageStatus, normalizePackageStatusWrite, packageStatusFilterValues } from '../shared/packageStatus';
import { loadHomeMemberMetrics, type HomePackagesQuery } from '../shared/homeMemberMetrics';
const eligible = { status: 'RECEIVED', userId: 10, shipmentId: null, claimReviewStatus: null, billingCategory: 'general' };
describe('package received compatibility policy, not a display-only shipping bypass', () => {
  it('aliases only exact package ARRIVED and preserves evidence-only edits/historical objects', () => {
    expect(normalizePackageStatus('ARRIVED')).toBe('RECEIVED');
    expect(normalizePackageStatus('WAREHOUSE_ARRIVED')).toBe('WAREHOUSE_ARRIVED');
    expect(packageStatusFilterValues('RECEIVED')).toEqual(['RECEIVED', 'ARRIVED']);
    expect(packageStatusFilterValues('ARRIVED')).toEqual(['RECEIVED', 'ARRIVED']);
    expect(packageStatusFilterValues('RETURNED')).toEqual(['RETURNED']);
    const raw = { status: 'ARRIVED', note: 'history' }; expect(normalizePackageStatusWrite(raw)).toEqual({ status: 'RECEIVED', note: 'history' }); expect(raw.status).toBe('ARRIVED');
    const evidence = { productUrl: 'https://invalid.test' }; expect(normalizePackageStatusWrite(evidence)).toBe(evidence);
  });
  it.each(['pending_info', 'pending_review', 'rejected', 'unknown', 'APPROVED', ''])('never authorizes active/unknown review %s through either alias', claimReviewStatus => {
    for (const status of ['RECEIVED', 'ARRIVED', 'RETURNED']) expect(isShippablePackageStatus({ ...eligible, status, claimReviewStatus })).toBe(false);
  });
  it('legacy ARRIVED requires explicit approval while ordinary received/returned retain non-claim eligibility', () => {
    for (const status of ['RECEIVED', 'RETURNED']) expect(isShippablePackageStatus({ ...eligible, status })).toBe(true);
    expect(isShippablePackageStatus({ ...eligible, status: 'ARRIVED' })).toBe(false);
    expect(isShippablePackageStatus({ ...eligible, status: 'ARRIVED', claimReviewStatus: 'approved' })).toBe(true);
    for (const status of ['UNCLAIMED', 'PENDING_INFO', 'PENDING_REVIEW', 'PENDING', 'IN_SHIPMENT', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'BOGUS']) expect(isShippablePackageStatus({ ...eligible, status, claimReviewStatus: 'approved' })).toBe(false);
  });
  it.each([{ userId: 0 }, { userId: -1 }, { userId: undefined }, { shipmentId: 0 }, { shipmentId: 9 }, { billingCategory: null }, { billingCategory: ' ' }, { billingCategory: 'pending_review' }])('unowned, linked or unpriced package is denied %#', patch => {
    expect(isShippablePackageStatus({ ...eligible, ...patch })).toBe(false);
  });
  it('preserves existing box-type authority and all-box-priced legacy category-null rows, not pending boxes', () => {
    expect(isShippablePackageStatus({ ...eligible, billingCategory: null, arrivedBoxesJson: [{ type: 'general' }, { type: 'custom_category' }] })).toBe(true);
    expect(isShippablePackageStatus({ ...eligible, billingCategory: null, arrivedBoxesJson: JSON.stringify([{ type: 'general' }]) })).toBe(true);
    for (const arrivedBoxesJson of [[{ type: 'general' }, { type: 'pending_review' }], [null], [1], [[]], '[invalid', {}, [{ type: '' }]]) expect(isShippablePackageStatus({ ...eligible, billingCategory: null, arrivedBoxesJson })).toBe(false);
    expect(isShippablePackageStatus({ ...eligible, arrivedBoxesJson: [{ type: '' }] })).toBe(true);
  });
  it('both preview/create and the transaction-time kernel use the authorization helper, not normalization', () => {
    const router = readFileSync(new URL('./routers/shipments.ts', import.meta.url), 'utf8');
    expect(router.match(/isShippablePackageStatus\(p\)/g)).toHaveLength(2);
    const warehouse = readFileSync(new URL('./services/warehouses.ts', import.meta.url), 'utf8');
    const kernel = warehouse.slice(warehouse.indexOf('export async function lockShipmentWarehousePackages'), warehouse.indexOf('/** Adds missing IDs'));
    expect(kernel).toContain('!isShippablePackageStatus(row)'); expect(kernel).toContain('assertLockedPackageSource(source, pkg)'); expect(kernel).toContain('lockActiveWarehouse'); expect(kernel).toContain('sameShipmentWarehouse');
  });
});

describe('received homepage uses guarded server total without duplicate alias buckets', () => {
  it('approved legacy all-box-priced sample is accepted and the exact ready total uses a single request', async () => {
    const queries: HomePackagesQuery[] = [];
    const result = await loadHomeMemberMetrics(async query => {
      queries.push(query);
      return query.status === 'PENDING_INFO' ? { data: [], total: 0 } : {
        data: [{ ...eligible, id: 1, status: 'ARRIVED', claimReviewStatus: 'approved', billingCategory: null, arrivedBoxesJson: [{ type: 'general' }] }], total: 41,
      };
    });
    expect(result.readyToShip).toEqual({ value: 41, status: 'ready' });
    expect(queries.filter(q => q.quickFilter === 'ready_to_ship')).toEqual([{ quickFilter: 'ready_to_ship', noShipment: true, page: 1, limit: 1 }]);
    expect(queries.filter(q => ['RECEIVED', 'ARRIVED', 'RETURNED'].includes(q.status ?? ''))).toHaveLength(0);
  });
  it.each(['pending_info', 'pending_review', 'rejected', 'unknown'])('active/unknown %s sample never becomes a ready or zero metric', async claimReviewStatus => {
    const result = await loadHomeMemberMetrics(async query => query.status === 'PENDING_INFO' ? { data: [], total: 0 } : {
      data: [{ ...eligible, id: 1, status: 'ARRIVED', claimReviewStatus }], total: 41,
    });
    expect(result.readyToShip).toEqual({ value: null, status: 'stale' });
  });
});
