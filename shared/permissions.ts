// ─── Admin Permission Modules ───
// Each module represents a functional area in the admin dashboard

export const PERMISSION_MODULES = {
  DASHBOARD: "dashboard",
  PACKAGES: "packages",
  SHIPMENTS: "shipments",
  USERS: "users",
  WALLET: "wallet",
  FURNITURE: "furniture",
  NEWS: "news",
  FAQ: "faq",
  NOTES: "notes",
  RATES: "rates",
  UNCLAIMED: "unclaimed",
  LOGS: "logs",
  LINE_SETTINGS: "line_settings",
  LINE_BROADCAST: "line_broadcast",
  STATIC_CONTENT: "static_content",
  SERVICE_ITEMS: "service_items",
  INVOICES: "invoices",
  PAYMENTS: "payments",
  TRANSFERS: "transfers",
  REFERRALS: "referrals",
  ECPAY_SETTINGS: "ecpay_settings",
  INVOICE_SETTINGS: "invoice_settings",
  SETTINGS: "settings",
  MEMBER_LEVELS: "member_levels",
  ROLES: "roles",
  WAREHOUSE_SCAN: "warehouse_scan",
  WAREHOUSE_FIND: "warehouse_find",
  MALL_PRODUCTS: "mall_products",
  MALL_COSTS: "mall_costs",
  MALL_ORDERS: "mall_orders",
  WAREHOUSES: "warehouses",
} as const;

export type PermissionModule = typeof PERMISSION_MODULES[keyof typeof PERMISSION_MODULES];

// Human-readable labels for each module
export const PERMISSION_LABELS: Record<PermissionModule, string> = {
  dashboard: "管理總覽",
  packages: "包裹管理",
  shipments: "集運單管理",
  users: "用戶管理",
  wallet: "錢包管理",
  furniture: "傢俱訂單",
  news: "新聞管理",
  faq: "FAQ 管理",
  notes: "筆記管理",
  rates: "費率管理",
  unclaimed: "無人認領",
  logs: "活動日誌",
  line_settings: "LINE 設定",
  line_broadcast: "LINE 推播",
  static_content: "靜態內容",
  service_items: "服務項目",
  invoices: "發票管理",
  payments: "付款管理",
  transfers: "轉帳對帳",
  referrals: "推薦獎勵",
  ecpay_settings: "金流設定",
  invoice_settings: "發票設定",
  settings: "系統設定",
  member_levels: "會員等級管理",
  roles: "角色權限管理",
  warehouse_scan: "掃碼入庫",
  warehouse_find: "包裹查找",
  mall_products: "商城商品管理",
  mall_costs: "商城私有成本",
  mall_orders: "商城訂單管理",
  warehouses: "倉庫管理",
};

// Group permissions into categories for the UI
export const PERMISSION_GROUPS: { label: string; modules: PermissionModule[] }[] = [
  {
    label: "總覽",
    modules: ["dashboard"],
  },
  {
    label: "業務管理",
    modules: ["packages", "shipments", "unclaimed", "furniture", "mall_products", "mall_orders"],
  },
  {
    label: "用戶與會員",
    modules: ["users", "member_levels", "referrals"],
  },
  {
    label: "財務管理",
    modules: ["wallet", "payments", "transfers", "invoices", "mall_costs"],
  },
  {
    label: "內容管理",
    modules: ["news", "faq", "notes", "static_content", "service_items"],
  },
  {
    label: "LINE 整合",
    modules: ["line_settings", "line_broadcast"],
  },
  {
    label: "系統設定",
    modules: ["settings", "rates", "ecpay_settings", "invoice_settings", "roles", "logs"],
  },
  {
    label: "倉庫作業",
    modules: ["warehouse_scan", "warehouse_find", "warehouses"],
  },
];

// All permission module codes as an array
export const ALL_PERMISSIONS: PermissionModule[] = Object.values(PERMISSION_MODULES);

// Check if a user has a specific permission
export function hasPermission(userPermissions: string[] | null | undefined, module: PermissionModule): boolean {
  if (!userPermissions) return false;
  // "super_admin" has all permissions
  if (userPermissions.includes("super_admin")) return true;
  return userPermissions.includes(module);
}
