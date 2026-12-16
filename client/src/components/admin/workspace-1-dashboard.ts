import { hasPermission } from "../../../../shared/permissions";

export type DashboardPendingCounts = {
  pendingShipments?: number | null;
  pendingDeposits?: number | null;
};

export type DashboardPendingWork = {
  id: "shipments" | "transactions";
  title: string;
  count: number | null;
  path: string;
  action: string;
  description: string;
};

/** These counts retain their original sources: AWAITING_REVIEW shipments and PENDING deposits. */
export function dashboardPendingWork(
  stats: DashboardPendingCounts,
  permissions: string[]
): DashboardPendingWork[] {
  const work: DashboardPendingWork[] = [];
  if (hasPermission(permissions, "shipments")) {
    work.push({
      id: "shipments",
      title: "待審核集運單",
      count: stats.pendingShipments ?? null,
      path: "/admin/shipments",
      action: "查看集運單清單",
      description: "到原清單選擇待審核集運單，再核對本件資料。",
    });
  }
  if (hasPermission(permissions, "wallet")) {
    work.push({
      id: "transactions",
      title: "待處理儲值交易",
      count: stats.pendingDeposits ?? null,
      path: "/admin/wallet#history",
      action: "查看交易紀錄",
      description: "查看原交易紀錄，依原交易狀態核對。",
    });
  }
  return work;
}

/** Keep the original role-directed landing order; selecting a workspace does not navigate. */
export function dashboardRedirectPath(permissions: string[]): string | undefined {
  if (hasPermission(permissions, "dashboard")) return undefined;
  const permToPath: Record<string, string> = {
    warehouse_scan: "/admin/warehouse-scan",
    warehouse_find: "/admin/warehouse-find",
    packages: "/admin/packages",
    mall_products: "/admin/mall/products",
    mall_orders: "/admin/mall/orders",
    warehouses: "/admin/warehouses",
    shipments: "/admin/shipments",
    users: "/admin/users",
    wallet: "/admin/wallet",
    transfers: "/admin/transfers",
    payments: "/admin/payments",
    invoices: "/admin/invoices",
    logs: "/admin/logs",
    unclaimed: "/admin/unclaimed",
  };
  return permissions.map(permission => permToPath[permission]).find(Boolean);
}

/** Do not broaden the existing dashboard warehouse permission gate. */
export function dashboardCanReadWarehouse(permissions: string[]): boolean {
  return ["super_admin", "warehouse_scan", "warehouse_find", "packages"].some(
    permission => permissions.includes(permission)
  );
}
