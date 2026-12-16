import { useEffect, useState } from 'react';

export const ADMIN_SETTINGS_TABS = ['company', 'warehouse', 'bank', 'announcement', 'logistics_tutorial', 'procurement', 'member', 'features', 'smtp', 'disclaimer', 'wallet_disclaimer', 'fee_reasons', 'cloudinary', 'push_templates', 'ranking', 'payment_api'] as const;
export const ADMIN_STATIC_CONTENT_TABS = ['about', 'contact', 'shipping_guide', 'terms', 'ui_text'] as const;

/** Known local tab IDs only: a fragment is never interpreted as a URL. */
export function readAdminContentTab(hash: string, allowed: readonly string[], fallback: string): string {
  const key = hash.startsWith('#') ? hash.slice(1) : hash;
  return allowed.includes(key) ? key : fallback;
}

/** Preserve deep links, query strings, and browser back/forward on the original page. */
export function useAdminContentTab(allowed: readonly string[], fallback: string) {
  const [tab, setTab] = useState(() => readAdminContentTab(typeof window === 'undefined' ? '' : window.location.hash, allowed, fallback));
  useEffect(() => {
    const sync = () => setTab(readAdminContentTab(window.location.hash, allowed, fallback));
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    sync();
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, [allowed, fallback]);
  const select = (value: string) => {
    const next = readAdminContentTab(value, allowed, fallback);
    setTab(next);
    if (typeof window !== 'undefined' && window.location.hash !== '#' + next) {
      window.history.pushState(null, '', window.location.pathname + window.location.search + '#' + next);
    }
  };
  return [tab, select] as const;
}

export const ADMIN_CONTENT_OWNERS = [
  { key: 'announcement', label: '首頁即時公告', path: '/admin/settings#announcement', permission: 'settings', owner: 'admin.settings.upsert · announcement（專用文件 schema）' },
  { key: 'ranking', label: '榜單核對', path: '/admin/settings#ranking', permission: 'settings', owner: 'piggyCoins.ranking（唯讀帳本核算；無人工調名次或倍率）' },
  { key: 'bank', label: '收款銀行資訊', path: '/admin/settings#bank', permission: 'settings', owner: 'admin.settings · bank_info（原銀行轉帳收款資訊）' },
  { key: 'payment_proof', label: '付款憑證通知與付款提醒', path: '/admin/line-settings#push', permission: 'line_settings', owner: '原 LINE 事件開關；付款憑證審核仍在集運單與核款流程' },
  { key: 'line_logs', label: 'LINE 通知查核', path: '/admin/line-settings#logs', permission: 'line_settings', owner: '原通知診斷；不重送未知通知' },
  { key: 'news', label: '新聞與公告文章', path: '/admin/news', permission: 'news', owner: 'admin.news（文章資料，不覆寫首頁公告）' },
  { key: 'faqs', label: 'FAQ 問答', path: '/admin/faq', permission: 'faq', owner: 'admin.faqs（問答／排序／啟用）' },
  { key: 'static_content', label: '靜態頁與服務條款', path: '/admin/static-content', permission: 'settings', owner: 'admin.staticContent · about/contact/shipping_guide/terms' },
  { key: 'ui_text', label: '文字與規則管理', path: '/admin/static-content#ui_text', permission: 'settings', owner: '管理說明與頁面文字；費率、金額與實際規則請到原設定修改。' },
  { key: 'logistics_tutorial', label: '物流操作教學', path: '/admin/settings#logistics_tutorial', permission: 'settings', owner: 'admin.settings · logistics_tutorial（專用教學 schema）' },
  { key: 'push_templates', label: 'LINE 事件模板', path: '/admin/settings#push_templates', permission: 'settings', owner: 'admin.pushTemplates（模板與實際群發分開）' },
  { key: 'line_broadcast', label: 'LINE 群發', path: '/admin/line-broadcast', permission: 'line_broadcast', owner: 'admin.lineBroadcast（唯一群發頁）' },
  { key: 'feature_config', label: '全域功能開關', path: '/admin/settings#features', permission: 'settings', owner: 'AdminSettings：一般鍵 admin.settings.upsert；六項新入口用 saveStarBossFeatures；pointsEnabled 僅主開關明確啟用時連動。開關不代替原金融／provider／scope 守衛。' },
] as const;

/** Work index only: retain original sidebar permissions, never grant a new authority. */
export function visibleAdminContentOwners(permissions: readonly string[] | undefined) {
  if (!permissions) return [];
  return ADMIN_CONTENT_OWNERS.filter(item => permissions.includes('super_admin') || permissions.includes(item.permission));
}
