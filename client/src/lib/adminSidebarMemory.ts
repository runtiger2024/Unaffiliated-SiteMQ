export const ADMIN_MENU_GROUPS = [
  { id: 'workbench', title: '營運工作台', mall: false, color: 'bg-blue-100 text-blue-900 border-blue-200', paths: ['/admin'] },
  { id: 'daily', title: '包裹與集運', mall: false, color: 'bg-sky-50 text-sky-900 border-sky-200', paths: ['/admin/packages', '/admin/shipments', '/admin/unclaimed', '/admin/product-links', '/admin/service-items'] },
  { id: 'warehouse', title: '倉庫作業', mall: false, color: 'bg-teal-50 text-teal-900 border-teal-200', paths: ['/admin/warehouses', '/admin/warehouse-scan', '/admin/warehouse-find', '/admin/warehouse-operations'] },
  { id: 'mall', title: '採購商城管理', mall: true, color: 'bg-amber-50 text-amber-900 border-amber-200', paths: ['/admin/mall/products', '/admin/mall/orders', '/admin/furniture'] },
  { id: 'members', title: '會員與推廣', mall: false, color: 'bg-violet-50 text-violet-900 border-violet-200', paths: ['/admin/users', '/admin/piggy-coins', '/admin/member-levels'] },
  { id: 'finance', title: '付款與發票', mall: false, color: 'bg-rose-50 text-rose-900 border-rose-200', paths: ['/admin/wallet', '/admin/payments', '/admin/payment-refund-completion', '/admin/invoices', '/admin/transfers', '/admin/invoice-settings', '/admin/reconciliation', '/admin/ecpay-settings'] },
  { id: 'content', title: '公告與內容', mall: false, color: 'bg-orange-50 text-orange-900 border-orange-200', paths: ['/admin/static-content', '/admin/news', '/admin/faq', '/admin/line-broadcast'] },
  { id: 'system', title: '系統與權限', mall: false, color: 'bg-slate-100 text-slate-900 border-slate-300', paths: ['/admin/rates', '/admin/logs', '/admin/line-settings', '/admin/roles', '/admin/settings'] },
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
