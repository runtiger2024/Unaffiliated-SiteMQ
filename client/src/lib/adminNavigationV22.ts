import { ADMIN_MENU_GROUPS } from './adminSidebarMemory';
import { adminPolicySearchTerms } from './adminPolicyNavigation';

export const ADMIN_NAV_ALIASES: Readonly<Record<string, string>> = {
  '/admin': '首頁 工作台 待辦 總覽',
  '/admin/packages': '包裹 分箱 貨態 照片 物流碼',
  '/admin/shipments': '集運 打包 物流 裝櫃 出貨',
  '/admin/service-items': '附加服務 運輸保障 服務項目',
  '/admin/warehouse-scan': '入庫 拍照 掃碼 相機 貨架',
  '/admin/warehouse-find': '查件 庫存 貨架 搜尋',
  '/admin/warehouse-operations': '海快 報價 開箱 驗貨',
  '/admin/users': '客戶 會員 RP 姓名',
  '/admin/member-levels': '商業會員 付費會員 等級 申請 核款 期限',
  '/admin/piggy-coins': '小豬幣 推廣 推薦 獎勵 活動 流水',
  '/admin/mall/products': '商城 商品 SKU 規格 價格 開關',
  '/admin/mall/orders': '商城 訂單 核款 退貨 退款 購買明細',
  '/admin/reconciliation': '商城 物流 對帳 購買明細 參考成本',
  '/admin/payment-refund-completion': '退款 取消 原款 查核 原結果',
  '/admin/ecpay-settings': '金流 藍新 綠界 信用卡 渠道',
  '/admin/settings': '功能開關 設定 費率 銀行',
  '/admin/wallet': '錢包 溢繳 抵扣 帳本',
  '/admin/transfers': '銀行轉帳 憑證 核款 對帳',
  '/admin/static-content': '教學 條款 內容 說明',
  '/admin/faq': 'FAQ 常見問題 問答 排序 啟用',
  '/admin/line-broadcast': 'LINE 推播 通知 群發',
};
export function adminNavigationMatches(item: { label: string; path: string }, query: string): boolean {
  const terms = query.trim().toLocaleLowerCase('zh-TW').split(/\s+/).filter(Boolean);
  const base = item.path.split('#')[0];
  const haystack = `${item.label} ${item.path} ${ADMIN_NAV_ALIASES[base] ?? ''} ${adminPolicySearchTerms(base)}`.toLocaleLowerCase('zh-TW');
  return terms.every(term => haystack.includes(term));
}
/** Receives already-authorized entries only. Never joins permissions or revives archives. */
export function groupAdminNavigation<T extends { path: string }>(items: readonly T[]) {
  const registered = new Set<string>(ADMIN_MENU_GROUPS.flatMap(group => [...group.paths]));
  return ADMIN_MENU_GROUPS.map(group => ({ ...group, items: items.filter(item =>
    (group.paths as readonly string[]).includes(item.path.split('#')[0]) || group.id === 'system' && !registered.has(item.path.split('#')[0])
  ) }));
}
