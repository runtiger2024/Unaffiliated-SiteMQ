export const ADMIN_MENU_GROUPS = [
  { id: 'daily', title: '日常管理', mall: false, color: 'bg-blue-50 text-blue-900 border-blue-200', paths: ['/admin', '/admin/packages', '/admin/shipments', '/admin/unclaimed', '/admin/product-links'] },
  { id: 'warehouse', title: '倉庫作業', mall: false, color: 'bg-teal-50 text-teal-900 border-teal-200', paths: ['/admin/warehouses', '/admin/warehouse-scan', '/admin/warehouse-find', '/admin/warehouse-operations'] },
  { id: 'mall', title: '採購商城管理', mall: true, color: 'bg-amber-50 text-amber-900 border-amber-200', paths: ['/admin/mall/products', '/admin/mall/orders', '/admin/furniture'] },
  { id: 'members', title: '會員與星星老闆', mall: false, color: 'bg-violet-50 text-violet-900 border-violet-200', paths: ['/admin/users', '/admin/agent-subscriptions', '/admin/agent-rewards', '/admin/private-verification', '/admin/invite-campaigns', '/admin/referrals', '/admin/member-levels'] },
  { id: 'finance', title: '付款與發票', mall: false, color: 'bg-rose-50 text-rose-900 border-rose-200', paths: ['/admin/wallet', '/admin/payments', '/admin/payment-refund-completion', '/admin/invoices', '/admin/transfers', '/admin/invoice-settings', '/admin/reconciliation', '/admin/ecpay-settings'] },
  { id: 'system', title: '內容與系統', mall: false, color: 'bg-slate-100 text-slate-900 border-slate-300', paths: ['/admin/service-items', '/admin/rates', '/admin/static-content', '/admin/news', '/admin/notes', '/admin/logs', '/admin/line-settings', '/admin/line-broadcast', '/admin/roles', '/admin/settings'] },
] as const;
export type AdminGroupId = typeof ADMIN_MENU_GROUPS[number]['id'];
export type AdminSidebarMemory = { version: 1; scrollTop: number; collapsed: Partial<Record<AdminGroupId, boolean>> };
export function adminSidebarKey(accountId: number | undefined, role: string | undefined): string | null {
  return Number.isSafeInteger(accountId) && Number(accountId) > 0 ? `piggy-admin-sidebar-v1:${accountId}:${role || 'unknown'}` : null;
}
export function readAdminSidebarMemory(raw: string | null): AdminSidebarMemory {
  const fallback: AdminSidebarMemory = { version: 1, scrollTop: 0, collapsed: {} };
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (!value || value.version !== 1 || !Number.isFinite(value.scrollTop) || value.scrollTop < 0 || value.scrollTop > 100000) return fallback;
    const collapsed: AdminSidebarMemory['collapsed'] = {};
    for (const group of ADMIN_MENU_GROUPS) if (typeof value.collapsed?.[group.id] === 'boolean') collapsed[group.id] = value.collapsed[group.id];
    return { version: 1, scrollTop: value.scrollTop, collapsed };
  } catch { return fallback; }
}
export function readStoredAdminSidebar(key: string | null): AdminSidebarMemory {
  try { return readAdminSidebarMemory(key && typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null); } catch { return readAdminSidebarMemory(null); }
}
export function saveStoredAdminSidebar(key: string | null, value: AdminSidebarMemory): void {
  try { if (key && typeof window !== 'undefined') window.sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be unavailable; navigation still works. */ }
}
