export const SUPPORT_ISSUES = { package: '包裹資料／補件', shipment: '集運／物流', payment: '付款資料／核款詢問', mall: '商城訂單', screen: '畫面操作', other: '其他' } as const;
export type SupportIssueType = keyof typeof SUPPORT_ISSUES;
export type SupportReference = { kind: 'tracking' | 'shipment' | 'mall_order'; value: string };
export const SUPPORT_SCREENS = ['首頁', '我的包裹', '包裹詳情', '我的集運', '集運詳情', '通知', '商城商品', '商城訂單', '包裹管理', '集運管理', '倉庫作業', '畫面操作'] as const;
export interface SupportDraft { issueType: SupportIssueType; description: string; includeReference: boolean; reference?: SupportReference; includeScreenSummary: boolean; screenLabel: string; symptom?: 'load' | 'unknown' | 'other' }
export function supportScreenLabel(pathname: string) {
  const path = pathname.split(/[?#]/)[0];
  if (path === '/') return '首頁';
  if (/^\/dashboard\/packages$/.test(path)) return '我的包裹';
  if (/^\/dashboard\/shipments$/.test(path)) return '我的集運';
  if (/^\/dashboard\/notifications$/.test(path)) return '通知';
  if (/^\/mall\/product\/\d+$/.test(path)) return '商城商品';
  if (/^\/mall\/orders(?:\/\d+)?$/.test(path)) return '商城訂單';
  if (path === '/admin/packages') return '包裹管理';
  if (path === '/admin/shipments') return '集運管理';
  if (['/admin/warehouse-scan', '/admin/warehouse-find'].includes(path)) return '倉庫作業';
  return '畫面操作';
}
const unsafe = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|https?:|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|<[^>]*>|(?:\+?886[-\s]?)?09\d{2}[-\s]?\d{3}[-\s]?\d{3}|\b0\d[-\s]?\d{6,8}\b|密碼|驗證碼|憑證|銀行帳號|身分證|身份證|access.?token|bearer\s|password|otp\b|database_url|\bselect\b.+\bfrom\b|\bat\s+\S+\s*\(|(?:error|exception):|伺服器|服務器|快照|版本|內部|來源|revision|runtime|channel/i;
export function validateSupportDraft(input: SupportDraft): { ok: true; draft: SupportDraft } | { ok: false; message: string } {
  if (!Object.hasOwn(SUPPORT_ISSUES, input.issueType)) return { ok: false, message: '請選擇問題類型。' };
  const description = String(input.description ?? '').trim();
  if (description.length > 300 || unsafe.test(description)) return { ok: false, message: '請以簡短文字描述，移除網址、個資、驗證資料與技術錯誤內容。' };
  let reference: SupportReference | undefined;
  if (input.includeReference) {
    const value = input.reference?.value?.trim() ?? '';
    const unsafeReference = /[\x00-\x1f\x7f<>\s@]|https?:|www\.|密碼|驗證碼|憑證|銀行帳號|身分證|身份證|token|bearer|password|otp|database_url|error:|exception:|伺服器|服務器|快照|版本|內部|來源|revision|runtime|channel/i;
    if (!['tracking', 'shipment', 'mall_order'].includes(input.reference?.kind ?? '') || !value || value.length > 128 || unsafeReference.test(value)) return { ok: false, message: '請只填寫您自己的案件單號，不要加入網址或個資。' };
    reference = { kind: input.reference!.kind, value };
  }
  return { ok: true, draft: { issueType: input.issueType, description, includeReference: input.includeReference, reference, includeScreenSummary: input.includeScreenSummary, screenLabel: SUPPORT_SCREENS.includes(input.screenLabel as never) ? input.screenLabel : '畫面操作', symptom: ['load', 'unknown', 'other'].includes(input.symptom ?? '') ? input.symptom : undefined } };
}
export function formatSupportSummary(input: SupportDraft): string {
  const result = validateSupportDraft(input); if (!result.ok) throw new Error(result.message);
  const d = result.draft; const lines = ['小跑豬客服問題摘要', `問題類型：${SUPPORT_ISSUES[d.issueType]}`];
  if (d.includeScreenSummary) lines.push(`畫面：${d.screenLabel}`);
  if (d.symptom) lines.push(`目前情況：${{ load: '無法載入', unknown: '送出結果尚未確認', other: '其他' }[d.symptom]}`);
  if (d.description) lines.push(`問題描述：${d.description}`);
  if (d.includeReference && d.reference) lines.push(`${{ tracking: '物流編號', shipment: '集運單號', mall_order: '商城訂單編號' }[d.reference.kind]}：${d.reference.value}`);
  return lines.join('\n');
}
