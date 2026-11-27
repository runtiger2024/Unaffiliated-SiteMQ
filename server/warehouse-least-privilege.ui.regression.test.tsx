import React, { type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
const h = vi.hoisted(() => ({ permissions: [] as string[], loading: false, error: false }));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({ loading: false, user: { id: 990001, name: '合成員工', role: 'user', email: null }, logout: () => undefined }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (s: string) => s }) }));
vi.mock('@/components/LanguageSwitcher', () => ({ LanguageSwitcher: () => null }));
vi.mock('@/hooks/useMobile', () => ({ useIsMobile: () => false }));
vi.mock('wouter', () => ({ useLocation: () => ['/admin/warehouse-operations', () => undefined] }));
vi.mock('@/lib/trpc', () => ({ trpc: {
  adminRoles: { myPermissions: { useQuery: () => ({ data: h.permissions, isLoading: h.loading, isError: h.error }) } },
  public: { setting: { useQuery: () => ({ data: { value: {} } }) } },
  admin: { badgeCounts: { useQuery: () => ({ data: {} }) } },
} }));
vi.mock('@/components/agentSubscription/PendingBadge', () => ({ AgentPendingBadge: () => null }));
vi.mock('@/hooks/useAdminSidebarMemory', () => ({ useAdminSidebarMemory: () => ({ contentRef: null, collapsed: {}, persistScroll: () => undefined, toggle: () => undefined }) }));
vi.mock('@/components/ui/sidebar', () => {
  const Box = ({ children, 'aria-label': label }: { children: ReactNode; 'aria-label'?: string }) => <div aria-label={label}>{children}</div>;
  return { Sidebar: Box, SidebarContent: Box, SidebarFooter: Box, SidebarGroup: Box, SidebarGroupContent: Box, SidebarGroupLabel: Box, SidebarHeader: Box, SidebarInset: Box, SidebarMenu: Box, SidebarMenuButton: Box, SidebarMenuItem: Box, SidebarProvider: Box, SidebarTrigger: Box, useSidebar: () => ({ state: 'expanded', toggleSidebar: () => undefined, openMobile: false }) };
});
import AdminDashboardLayout from '../client/src/components/AdminDashboardLayout';
const draw = () => renderToStaticMarkup(<AdminDashboardLayout><p>LOCAL TEST CONTENT</p></AdminDashboardLayout>);
beforeEach(() => { h.permissions = ['warehouse_scan', 'warehouse_find', 'warehouse_scope:2']; h.loading = false; h.error = false; });
describe('actual sidebar minimum warehouse employee contract', () => {
  it('warehouse_scan shows scan/find/operations but does not show global shipments/packages/product links', () => {
    const html = draw();
    for (const label of ['到貨入庫', '倉庫查件', '開箱驗貨與海快報價']) expect(html).toContain(label);
    for (const label of ['包裹管理', '集運單管理', '附加服務項目', '商品連結一覽', '付款管理']) expect(html).not.toContain(`aria-label="${label}"`);
  });
  it('legacy shipments-only staff retains operations and global shipment entry but not package entry', () => {
    h.permissions = ['shipments', 'warehouse_scope:2']; const html = draw();
    expect(html).toContain('aria-label="開箱驗貨與海快報價"'); expect(html).toContain('aria-label="集運單管理"');
    expect(html).not.toContain('aria-label="包裹管理"'); expect(html).not.toContain('aria-label="到貨入庫"');
  });
  it('warehouse_find alone does not gain quote/inspection operations or global entries', () => {
    h.permissions = ['warehouse_find', 'warehouse_scope:2']; const html = draw();
    expect(html).toContain('aria-label="倉庫查件"');
    for (const label of ['開箱驗貨與海快報價', '到貨入庫', '集運單管理', '包裹管理']) expect(html).not.toContain(`aria-label="${label}"`);
  });
  it('permission loading never displays authorized entries prematurely', () => {
    h.loading = true; const html = draw();
    expect(html).toContain('正在載入管理選單'); expect(html).not.toContain('aria-label="開箱驗貨與海快報價"');
  });
  it('account dialog distinguishes new minimum grants from additive reuse retaining old duties', () => {
    const source = readFileSync(new URL('../client/src/components/WarehouseAccountDialog.tsx', import.meta.url), 'utf8');
    expect(source).toContain('不授予全站包裹管理、集運單管理／核款或完整管理員權限');
    expect(source).toContain('原有其他權限及職務不會撤銷'); expect(source).toContain('不會將原會員縮減為最小權限');
  });
});
