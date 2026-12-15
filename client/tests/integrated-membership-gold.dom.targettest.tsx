import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { observable } from '@trpc/server/observable';
import { TRPCClientError } from '@trpc/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { trpc } from '../src/lib/trpc';
import AdminMemberLevels from '../src/pages/admin/AdminMemberLevels';
import { resetWebSession } from '../src/lib/v402W0/session';
import { emptyMembershipConfig } from '../../shared/businessMembership';

// Actual page, Layout, Radix UI, auth/session and tRPC hooks. Only the transport is synthetic.
// No target module, UI component or React hook is mocked; mutation transport always refuses.
const base = { id: 1, name: '歷史中性金卡', code: 'GOLD', sortOrder: 10, color: '#6B7280', icon: '', minShipments: 0, minSpending: '0', discountRate: '0', pointsMultiplier: '1.00', freeInsurance: false, prioritySupport: false, description: '', benefits: [], isDefault: false, isActive: false };
let levels: any[], host: HTMLDivElement, root: Root, client: QueryClient, reads: string[], writes: string[];
beforeEach(async () => {
  localStorage.clear(); sessionStorage.clear();
  await resetWebSession(9);
  window.history.replaceState(null, '', '/admin/member-levels');
  levels = [{ ...base }, { ...base, id: 2, name: '普通會員', code: 'NORMAL', isActive: true, isDefault: true }];
  reads = []; writes = [];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); client.clear(); expect(writes).toEqual([]); });
async function draw() {
  const rpc = trpc.createClient({ links: [() => ({ op }) => observable(observer => {
    if (op.type !== 'query') { writes.push(op.path); observer.error(TRPCClientError.from(new Error('FIXTURE_MUTATION_FORBIDDEN'))); return; }
    reads.push(op.path);
    const responses: Record<string, any> = {
      'auth.me': { id: 9, role: 'admin', name: '合成管理員', email: 'fixture@example.invalid' },
      'adminRoles.myPermissions': ['super_admin'],
      'public.setting': null,
      'admin.badgeCounts': {},
      'memberLevels.adminList': levels,
      'businessMembership.adminConfig': { version: 1, config: { ...emptyMembershipConfig, revision: 'synthetic-gold-dom' } },
      'businessMembership.adminApplications': [],
      'businessMembership.adminLifecycle': { items: [], total: 0, serverNow: '2026-12-15T08:00:00.000Z', expiringDays: 30, periodRule: 'START_INCLUSIVE_END_EXCLUSIVE' },
      'agentSubscriptions.adminPendingCount': 0,
    };
    if (!Object.hasOwn(responses, op.path)) { observer.error(TRPCClientError.from(new Error('UNMODELED_FIXTURE_READ:' + op.path))); return; }
    observer.next({ result: { data: responses[op.path] } }); observer.complete();
  })] });
  await act(async () => root.render(<trpc.Provider client={rpc} queryClient={client}><QueryClientProvider client={client}><AdminMemberLevels /></QueryClientProvider></trpc.Provider>));
  await act(async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setTimeout(resolve, 25)); });
}
const titles = () => [...host.querySelectorAll('[data-slot="card-title"]')].map(node => node.textContent);
describe('currentWeb membership admin GOLD real DOM with query transport fixture', () => {
  it('hides only archived neutral GOLD and retains normal membership and business panel without writes', async () => {
    await draw();
    expect(titles()).not.toContain('歷史中性金卡'); expect(titles()).toContain('普通會員');
    expect(host.textContent).toContain('會員等級管理'); expect(host.textContent).toContain('商業會員');
    expect(reads).toContain('memberLevels.adminList'); expect(reads).toContain('businessMembership.adminConfig');
    expect(levels[0]).toEqual(base);
  });
  it('retains active GOLD and archived GOLD with original real entitlements', async () => {
    levels = [
      { ...base, id: 3, name: '有效金卡原權益', isActive: true },
      { ...base, id: 4, name: '原折扣金卡', discountRate: '0.01' },
      { ...base, id: 5, name: '原積分金卡', pointsMultiplier: '1.50' },
      { ...base, id: 6, name: '原保障金卡', freeInsurance: true },
      { ...base, id: 7, name: '原福利金卡', benefits: ['原權益保留'] },
    ];
    const original = JSON.stringify(levels); await draw();
    for (const level of levels) expect(titles()).toContain(level.name);
    expect(host.textContent).toContain('原權益保留'); expect(JSON.stringify(levels)).toBe(original);
  });
});
