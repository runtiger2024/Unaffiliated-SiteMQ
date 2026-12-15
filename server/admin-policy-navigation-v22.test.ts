import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ADMIN_POLICY_SOURCES, ADMIN_POLICY_OWNERS, adminPolicySearchTerms, visibleAdminPolicyOwners } from '../client/src/lib/adminPolicyNavigation';
import { adminNavigationMatches, groupAdminNavigation } from '../client/src/lib/adminNavigationV22';
const root = process.env.COVERAGE_BASE_WEB || path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'client/src/App.tsx'), 'utf8');
const layout = fs.readFileSync(path.join(root, 'client/src/components/AdminDashboardLayout.tsx'), 'utf8');
const entries = [...layout.matchAll(/label: "([^"]+)", path: "([^"]+)", perm: "([^"]+)"/g)].map(([, label, path, perm]) => ({ label, path, perm }));
const archived = new Set(['/admin/agent-subscriptions', '/admin/agent-rewards', '/admin/private-verification', '/admin/invite-campaigns', '/admin/furniture', '/admin/notes', '/admin/referrals']);

describe('policy registry and authorized global navigation', () => {
  it('preserves seven distinct source records while using two existing page owners', () => {
    expect(ADMIN_POLICY_SOURCES).toHaveLength(7);
    expect(new Set(ADMIN_POLICY_SOURCES.map(item => item.key)).size).toBe(7);
    expect(ADMIN_POLICY_OWNERS).toHaveLength(2);
    for (const item of ADMIN_POLICY_SOURCES) {
      expect(app).toContain(`path="${item.path}"`);
      expect(entries.some(entry => entry.path === item.path)).toBe(true);
      expect(archived.has(item.path)).toBe(false);
      expect(item.source.length).toBeGreaterThan(0);
    }
  });
  it.each([
    ['/admin/piggy-coins', '新客券'], ['/admin/piggy-coins', '新會員 免費券'],
    ['/admin/piggy-coins', '日常回饋'], ['/admin/piggy-coins', '原報價 3%'],
    ['/admin/piggy-coins', '推廣大使'], ['/admin/piggy-coins', '大使 開關'],
    ['/admin/member-levels', '商業會員 年費'], ['/admin/member-levels', '即將到期'],
    ['/admin/member-levels', '例外 退費'], ['/admin/member-levels', '條款 生效'],
  ])('search %s finds %s without creating another route', (route, query) => {
    const visible = entries.filter(item => !archived.has(item.path));
    const matched = visible.filter(item => adminNavigationMatches(item, query));
    expect(matched.some(item => item.path === route)).toBe(true);
    const grouped = groupAdminNavigation(matched).flatMap(group => group.items);
    expect(grouped).toEqual(expect.arrayContaining(matched));
    expect(new Set(grouped.map(item => item.path)).size).toBe(grouped.length);
  });
  it('search cannot add hidden or ungranted entries', () => {
    const granted = entries.filter(item => item.perm === 'warehouse_scan' || item.perm === 'warehouse_find');
    expect(groupAdminNavigation(granted.filter(item => adminNavigationMatches(item, '新客券'))).flatMap(group => group.items)).toEqual([]);
    expect(adminPolicySearchTerms('/admin/agent-rewards')).toBe('');
    expect(adminNavigationMatches({ label: '包裹管理', path: '/admin/packages' }, '新客券')).toBe(false);
  });
  it.each([undefined, [], ['settings'], ['member_levels'], ['super_admin']])('delegated role cannot inherit policy pages from %j', permissions => {
    expect(visibleAdminPolicyOwners(permissions, 'user')).toEqual([]);
  });
  it('missing permission read and absent role stay closed', () => {
    expect(visibleAdminPolicyOwners(undefined, 'admin')).toEqual([]);
    expect(visibleAdminPolicyOwners([], 'admin')).toEqual([]);
    expect(visibleAdminPolicyOwners(['super_admin'], undefined)).toEqual([]);
  });
  it('confirmed full admin retains the existing two owners, not legacy subscriptions', () => {
    expect(visibleAdminPolicyOwners(['super_admin'], 'admin')).toEqual([...ADMIN_POLICY_OWNERS]);
    expect(visibleAdminPolicyOwners(['settings'], 'admin').map(item => item.path)).toEqual(['/admin/piggy-coins', '/admin/member-levels']);
  });
  it('original page restrictions and middleware remain unchanged', () => {
    expect(layout).toContain('!archivedAdminPaths.has(item.path)');
    expect(layout).toContain('filteredMenuItems.filter(item => adminNavigationMatches(item, menuSearch))');
    expect(layout).toContain('item.path === "/admin/piggy-coins" ? user?.role === "admin"');
    expect(fs.readFileSync(path.join(root, 'client/src/pages/admin/BusinessMembershipAdmin.tsx'), 'utf8')).toContain('auth.user?.role === "admin"');
  });
});
