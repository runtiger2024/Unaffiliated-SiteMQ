/** Read-only display mapping in this business context; never map DTOs, hashes or write payloads. */
export function starBossText(value: string | null | undefined): string {
  return (value ?? '').replace(/成為當代理/g, '成為星星老闆').replace(/(法定代理人|授權代理|物流代理|網路代理(?:伺服器)?|代理人|代理伺服器)|代理/g, (match, preserved: string | undefined) => preserved ?? '星星老闆');
}
export function starBossFeatureLabel(key: string, fallback: string): string {
  return ({ agentSubscriptionEnabled: '成為星星老闆', agentLeaderboardEnabled: '星星老闆排行榜', agentWithdrawalEnabled: '星星老闆提現' } as Record<string, string>)[key] ?? fallback;
}
type Evidence = { businessCapability?: unknown; state?: unknown; checkedAt?: unknown; timeZone?: unknown; activePeriod?: { purchaseId?: unknown; startAt?: unknown; endAt?: unknown } | null };
const time = (value: unknown) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) ? Date.parse(value) : NaN;
/** Server checkedAt, not role/payment/client clock. End is exclusive. */
export function starBossQualification(status: Evidence | null | undefined) {
  const unknown = { active: false, label: '星星老闆資格待確認' };
  if (!status || status.businessCapability !== 'AGENT_SUBSCRIPTION' || status.timeZone !== 'Asia/Taipei' || !Number.isFinite(time(status.checkedAt))) return unknown;
  if (status.state === 'INACTIVE') return { active: false, label: '一般會員' };
  if (status.state === 'EXPIRED') return { active: false, label: '星星老闆資格已到期' };
  if (status.state !== 'ACTIVE') return unknown;
  const period = status.activePeriod;
  if (!period || typeof period.purchaseId !== 'number' || !Number.isSafeInteger(period.purchaseId) || period.purchaseId <= 0) return unknown;
  const start = time(period.startAt), end = time(period.endAt), checked = time(status.checkedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || checked < start) return unknown;
  return checked >= end ? { active: false, label: '星星老闆資格已到期' } : { active: true, label: '星星老闆資格有效' };
}
export function referralQualificationNotice(status: Evidence | null | undefined): string {
  const q = starBossQualification(status);
  return q.active
    ? '星星老闆資格有效；只有有效期間推薦新用戶才可能取得推薦積分，須符合後端規則並以真事件與入帳紀錄為準。'
    : `${q.label}；普通會員推薦不給新積分，仍可分享或綁推薦碼。到期或資格待確認不授予推薦獲點資格；日後開通不追溯補點。`;
}

/** Only known star-boss notification types/paths. Historical row stays untouched. */
export function starBossNotificationText(value: string, row: { type?: string | null; link?: string | null }): string {
  const business = /^agent(?:_|$)/i.test(row.type ?? '') || /^\/(?:dashboard\/|admin\/)?agent-(?:subscriptions?|rewards)(?:[/?#]|$)/.test(row.link ?? '');
  return business ? starBossText(value) : value;
}
