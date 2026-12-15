import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { ADMIN_MENU_GROUPS, readAdminSidebarMemory } from '../client/src/lib/adminSidebarMemory';
import { adminNavigationMatches, groupAdminNavigation } from '../client/src/lib/adminNavigationV22';
const source = fs.readFileSync(new URL('../client/src/components/AdminDashboardLayout.tsx', import.meta.url), 'utf8');
const entries = [...source.matchAll(/label: "([^"]+)", path: "([^"]+)", perm: "([^"]+)"/g)].map(([, label, path, perm]) => ({ label, path, perm }));
const archived = new Set(['/admin/agent-subscriptions','/admin/agent-rewards','/admin/private-verification','/admin/invite-campaigns','/admin/furniture','/admin/notes','/admin/referrals']);
describe('V2.2 true admin navigation', () => {
  it('contains every original item plus four existing deep links and the restored FAQ route', () => {
    const baseline = fs.readFileSync(new URL('../../checks/parent-layout-before/AdminDashboardLayout.tsx', import.meta.url), 'utf8');
    const originalPaths = [...baseline.matchAll(/label: "[^"]+", path: "([^"]+)", perm: "[^"]+"/g)].map(([, path]) => path);
    expect(entries).toHaveLength(originalPaths.length + 5);
    for (const path of originalPaths) expect(entries.some(item => item.path === path)).toBe(true); expect(new Set(entries.map(item => item.path)).size).toBe(entries.length);
    expect(entries.find(item => item.path === '/admin/member-levels')?.label).toBe('會員等級與商業會員');
    expect(entries.find(item => item.path === '/admin/agent-subscriptions')?.label).toContain('星星老闆');
  });
  it('groups every authorized live route exactly once across eight colour categories', () => {
    const live = entries.filter(item => !archived.has(item.path));
    const result = groupAdminNavigation(live);
    expect(result).toHaveLength(8);
    expect(new Set(ADMIN_MENU_GROUPS.map(group => group.id)).size).toBe(8);
    const paths = result.flatMap(group => group.items.map(item => item.path));
    expect(paths.sort()).toEqual(live.map(item => item.path).sort());
    expect(new Set(paths).size).toBe(paths.length);
  });
  it('unknown future authorized route falls back once instead of disappearing', () => {
    const item = { path: '/admin/future-verified-module', label: '未來已授權項目' };
    const groups = groupAdminNavigation([item]);
    expect(groups.flatMap(group => group.items)).toEqual([item]);
    expect(groups.find(group => group.id === 'system')?.items).toEqual([item]);
  });
  it.each([
    ['/admin/member-levels', '商業', true], ['/admin/mall/orders', '退貨', true],
    ['/admin/warehouse-scan', '拍照', true], ['/admin/warehouse-find', '貨架', true],
    ['/admin/ecpay-settings', '藍新', true], ['/admin/wallet', '溢繳', true],
    ['/admin/shipments', '打包 物流', true], ['/admin/packages', '商城', false],
  ])('search %s with %s preserves item identity', (path, query, expected) => {
    const item = entries.find(item => item.path === path)!;
    expect(adminNavigationMatches(item, query)).toBe(expected);
  });
  it('search grouping cannot introduce hidden, archived or ungranted entries', () => {
    const granted = entries.filter(item => item.perm === 'warehouse_scan' || item.perm === 'warehouse_find');
    const result = groupAdminNavigation(granted.filter(item => adminNavigationMatches(item, '貨架')));
    expect(result.flatMap(group => group.items).every(item => granted.includes(item))).toBe(true);
    expect(result.flatMap(group => group.items).some(item => item.path === '/admin/wallet')).toBe(false);
  });
  it('retains old schema and six IDs while accepting two new section collapse keys', () => {
    const value = readAdminSidebarMemory(JSON.stringify({ version: 1, scrollTop: 280, collapsed: { daily: true, members: true, workbench: true, content: true, arbitrary: true } }));
    expect(value).toEqual({ version: 1, scrollTop: 280, collapsed: { daily: true, members: true, workbench: true, content: true } });
  });
  it('applies search to already-authorized items and preserves live role and archive guards', () => {
    expect(source).toContain('filteredMenuItems.filter(item => adminNavigationMatches(item, menuSearch))');
    expect(source).toContain('!archivedAdminPaths.has(item.path)');
    expect(source).toContain('strictAdminPaths.has(item.path)');
    expect(source).toContain('sidebarMemory.persistScroll(); setLocation(item.path);');
    expect(source).toContain('aria-label="開啟管理選單"');
    expect(source).toContain('/assets/major-v22/admin-pig.png');
    expect(source).not.toContain('cloudfront.net');
  });
});
