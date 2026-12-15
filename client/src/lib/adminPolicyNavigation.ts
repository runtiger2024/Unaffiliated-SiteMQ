export const ADMIN_POLICY_SOURCES = [
  { key: 'coin_master', label: '小豬幣基本功能', path: '/admin/piggy-coins', source: 'piggy_coin_policy.enabled / effective_at / revision', api: 'piggyCoins.adminSaveRules', search: '小豬幣 基本功能 開關 生效 版本 規則' },
  { key: 'newcomer_vouchers', label: '新會員免費券', path: '/admin/piggy-coins', source: 'piggy_coin_policy.config.newcomerVouchers', api: 'piggyCoins.adminSaveRules', search: '新客券 新會員 免費券 註冊 五張 100 每單一張 開關 生效' },
  { key: 'daily_rewards', label: '日常回饋與推薦', path: '/admin/piggy-coins', source: 'piggy_coin_policy.config.dailyRewards', api: 'piggyCoins.adminSaveRules', search: '日常回饋 自用 推薦 一般 商業 比例 上限 開關 生效' },
  { key: 'daily_cost', label: '日常成本政策', path: '/admin/piggy-coins', source: 'piggy_coin_policy.config.dailyRewards / daily.basis / daily.reserve', api: 'piggyCoins.adminSaveRules', search: '成本 政策 預留 原報價 基本運費 固定 3% 預算' },
  { key: 'ambassador', label: '推廣大使與活動核實', path: '/admin/piggy-coins', source: 'piggy_coin_policy.config.activities / piggy_coin_submissions', api: 'piggyCoins.adminSaveRules / piggyCoins.adminReview / piggyCoins.adminVerifyDue', search: '推廣大使 大使 首發 活動 審核 人工核實 設定 開關' },
  { key: 'business_membership', label: '商業會員方案與申請', path: '/admin/member-levels', source: 'business_membership_config / business_membership_applications', api: 'businessMembership.saveConfig / businessMembership.review', search: '商業會員 年費 方案 申請 核款 條款 同意 開關 生效' },
  { key: 'membership_lifecycle', label: '商業會員期限與例外退費', path: '/admin/member-levels', source: 'business_membership_applications / business_membership_refunds / business_membership_receipts', api: 'businessMembership.adminLifecycle / businessMembership.disable / businessMembership.adminRequestRefund / businessMembership.reviewRefund / businessMembership.completeRefund', search: '商業會員 生效 到期 即將到期 名單 停用 例外 退費 退款 原收據' },
] as const;

export const ADMIN_POLICY_OWNERS = [
  { key: 'coin_policies', label: '小豬幣、新會員免費券、日常回饋與推廣大使', path: '/admin/piggy-coins', owner: '小豬幣管理：版本化保存基本功能、新會員免費券及日常回饋的獨立開關與生效時間；活動核實與原請求收據沿用同頁流程。' },
  { key: 'business_membership', label: '商業會員方案、期限與例外退費', path: '/admin/member-levels', owner: '會員等級與商業會員：保存原方案與條款；申請核款、期限名單、受控停用及例外退費沿用商業會員原來源與收據。' },
] as const;

/** 原頁完整管理員限制；來源索引不授予管理權限。 */
export function visibleAdminPolicyOwners(permissions: readonly string[] | undefined, role: string | undefined) {
  return role === 'admin' && permissions && permissions.length > 0 ? [...ADMIN_POLICY_OWNERS] : [];
}

export function adminPolicySearchTerms(path: string): string {
  return ADMIN_POLICY_SOURCES.filter(item => item.path === path).map(item => item.search).join(' ');
}
