import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({
  status: null as any,
  flags: { agentSubscriptionEnabled: true } as any,
  summary: undefined as any, rewards: undefined as any, referred: undefined as any,
  config: { enableReferral: true, referrerPoints: 37, refereePoints: 19, pointsPerShipment: 7, maxMonthlyReferralPoints: 411 } as any,
  pending: false, failureKind: null as any,
}));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (s: string) => s }) }));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 101, memberNo: 'RP_TEST_101' } }) }));
vi.mock('@/components/UserDashboardLayout', () => ({ default: ({ children }: any) => <main>{children}</main> }));
// SSR-only router boundary: preserve real links/children, never read browser location.
// The real page, FeatureHero, MemberSummary, qualification and onClick fences remain intact.
vi.mock('wouter', () => ({ Link: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/v402WH/useWHRead', () => ({ useWHSession: () => ({ accountId: 101, epoch: 1 }), useWHRead: () => ({ value: fixture.status, pending: fixture.pending, failureKind: fixture.failureKind }) }));
vi.mock('@/lib/trpc', () => ({ trpc: {
  useUtils: () => ({ client: { agentSubscriptions: { getMyStatus: { query: vi.fn() } } } }),
  public: { clientFeatures: { useQuery: () => ({ data: fixture.flags, isError: false }) } },
  referral: {
    getMyCode: { useQuery: () => ({ data: fixture.summary, isLoading: false }) },
    getShareLink: { useQuery: () => ({ data: { code: 'RP_TEST_101', link: 'https://run-piggy.com/?ref=RP_TEST_101' } }) },
    myRewards: { useQuery: () => ({ data: fixture.rewards }) },
    myReferrer: { useQuery: () => ({ data: undefined }) },
    myReferredUsers: { useQuery: () => ({ data: fixture.referred }) },
    getConfig: { useQuery: () => ({ data: fixture.config }) },
    useCode: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
  },
} }));
import Referral from '@/pages/dashboard/Referral';
const active = { businessCapability: 'AGENT_SUBSCRIPTION', state: 'ACTIVE', timeZone: 'Asia/Taipei', checkedAt: '2031-06-01T12:00:00.000Z', activePeriod: { purchaseId: 42, startAt: '2031-06-01T12:00:00.000Z', endAt: '2032-06-01T12:00:00.000Z' } };
beforeEach(() => {
  vi.stubGlobal('window', { location: { origin: 'https://run-piggy.com' } });
  fixture.status = null;
  fixture.summary = undefined;
  fixture.rewards = undefined;
  fixture.referred = undefined;
  fixture.config = { enableReferral: true, referrerPoints: 37, refereePoints: 19, pointsPerShipment: 7, maxMonthlyReferralPoints: 411 };
  fixture.flags = { agentSubscriptionEnabled: true, agentLeaderboardEnabled: false, agentWithdrawalEnabled: false, pointsEnabled: false, inviteCampaignEnabled: false };
  fixture.pending = false;
  fixture.failureKind = null;
});
afterEach(() => vi.unstubAllGlobals());

function valueFor(html: string, label: string) {
  const pair = Array.from(html.matchAll(/<p\b[^>]*>([^<]*)<\/p>\s*<p\b[^>]*>([^<]*)<\/p>/g)).find(match => match[2] === label);
  expect(pair, label).toBeDefined();
  return pair![1];
}
function expectOrdinaryPolicy(html: string) {
  expect(html).toContain('一般會員也可邀請好友賺積分折運費');
  expect(html).toContain('提現須有有效星星老闆資格，且限有效期間的新推薦回饋');
  expect(html).toContain('一般會員期間及歷史積分不轉為可提現積分');
  expect(html).not.toContain('星星老闆資格有效；有效期間的新推薦回饋可依規則申請提現');
  expect(html).not.toContain('普通會員推薦不給新積分');
}
function expectRealSettingsNotCredit(html: string) {
  expect(valueFor(html, '每單回饋積分設定')).toBe('7');
  expect(valueFor(html, '每月推薦回饋積分上限')).toBe('411');
  expect(html).toContain('註冊不立即贈點，完成服務後以入帳紀錄為準；設定值不代表功能已啟用');
  expect(html).not.toContain('>37</p>');
  expect(html).not.toContain('>19</p>');
  expect(html).not.toContain('有效星星老闆推薦設定（非已入帳）');
  expect(html).not.toContain('雙方獲獎');
  expect(html).not.toContain('都能獲得');
}
function expectFinancialEntriesClosed(html: string) {
  expect(html).not.toContain('href="/dashboard/agent-rewards"');
  expect(html).not.toContain('href="/dashboard/private-verification"');
  expect(html).not.toContain('href="/dashboard/wallet"');
  expect(html).not.toContain('href="/dashboard/shipments"');
}

describe('actual referral SSR ordinary freight points and source-limited cash policy', () => {
  it('ordinary unknown can earn freight points after verified payment/service; unknown is not zero or credited cash', () => {
    const html = renderToStaticMarkup(<Referral />);
    expect(html).toContain('分享給好友');
    expect(html).toContain('複製邀請連結');
    expect(html).toContain('data-brand-artwork="inviteBanner"');
    expect(html).toContain('好友完成核款及集運服務後依規則回饋');
    expect(html).toContain('註冊綁定不會立即贈點');
    expect(html).toContain('href="/dashboard/agent-subscription"');
    expectOrdinaryPolicy(html);
    expect(valueFor(html, '已推薦好友')).toBe('待確認');
    expect(valueFor(html, '歷史累計回饋（非可用餘額）')).toBe('待確認');
    expect(valueFor(html, '獎勵紀錄')).toBe('待確認');
    expect(html).toContain('推薦紀錄暫時無法讀取，請稍後再試');
    expect(html).not.toContain('尚無推薦紀錄');
    expect(html).not.toContain('>0 點<');
    expectRealSettingsNotCredit(html);
    expectFinancialEntriesClosed(html);
  });

  it('true active evidence displays actual per-shipment/month-cap settings and history, not guaranteed points or approval', () => {
    fixture.status = active;
    fixture.summary = { referralCode: 'RP_TEST_101', totalReferred: 2, totalRewards: 17 };
    fixture.rewards = [];
    fixture.referred = [{ id: 102, name: '合成好友', createdAt: active.checkedAt }, { id: 103, name: '合成好友二', createdAt: active.checkedAt }];
    const html = renderToStaticMarkup(<Referral />);
    expect(html).toContain('星星老闆資格有效');
    expect(html).toContain('有效期間的新推薦回饋可依規則申請提現，仍需本人資料及人工審核');
    expect(html).toContain('href="/dashboard/agent-subscription"');
    expect(html).toContain('年費與續訂');
    expect(valueFor(html, '已推薦好友')).toBe('2');
    expect(valueFor(html, '歷史累計回饋（非可用餘額）')).toBe('17');
    expect(valueFor(html, '獎勵紀錄')).toBe('0');
    expect(html).toContain('尚無推薦紀錄');
    expectRealSettingsNotCredit(html);
    expectFinancialEntriesClosed(html);
  });

  it.each(['end', 'unknown', 'loading', 'error', 'missing', 'featureClosed', 'expired', 'inactive', 'badDate', 'futureStart'])('stale or incomplete %s cannot turn ordinary/history points into cash; public settings do not imply active eligibility', k => {
    fixture.status = { ...active };
    if (k === 'end') fixture.status.checkedAt = active.activePeriod.endAt;
    if (k === 'unknown') fixture.status.state = 'UNAVAILABLE';
    if (k === 'missing') fixture.status.activePeriod = null;
    if (k === 'loading') fixture.pending = true;
    if (k === 'error') fixture.failureKind = 'OFFLINE';
    if (k === 'featureClosed') fixture.flags = { agentSubscriptionEnabled: false, agentLeaderboardEnabled: false, agentWithdrawalEnabled: false, pointsEnabled: false };
    if (k === 'expired') fixture.status.state = 'EXPIRED';
    if (k === 'inactive') fixture.status.state = 'INACTIVE';
    if (k === 'badDate') fixture.status.checkedAt = 'invalid';
    if (k === 'futureStart') fixture.status.checkedAt = '2031-06-01T11:59:59.999Z';
    const html = renderToStaticMarkup(<Referral />);
    expectOrdinaryPolicy(html);
    expect(html).not.toContain('星星老闆資格有效');
    expectRealSettingsNotCredit(html);
    expectFinancialEntriesClosed(html);
    if (k === 'featureClosed') {
      expect(html).not.toContain('href="/dashboard/agent-subscription"');
      expect(html).toContain('星星老闆資格申請目前尚未開放，已累積的積分與紀錄仍保留');
    }
  });

  it.each([undefined, null, { enableReferral: false, pointsPerShipment: 7, maxMonthlyReferralPoints: 411 }, { enableReferral: 'true', pointsPerShipment: 7, maxMonthlyReferralPoints: 411 }])('missing or non-true referral config %j never invents numeric settings', config => {
    fixture.config = config;
    const html = renderToStaticMarkup(<Referral />);
    expectOrdinaryPolicy(html);
    expect(html).not.toContain('每單回饋積分設定');
    expect(html).not.toContain('每月推薦回饋積分上限');
    expect(valueFor(html, '歷史累計回饋（非可用餘額）')).toBe('待確認');
    expectFinancialEntriesClosed(html);
  });

  it('enabled config with unknown amounts displays unknown rather than fake zero; fractional values stay integer points', () => {
    fixture.config = { enableReferral: true };
    let html = renderToStaticMarkup(<Referral />);
    expect(valueFor(html, '每單回饋積分設定')).toBe('待確認');
    expect(valueFor(html, '每月推薦回饋積分上限')).toBe('待確認');
    fixture.config = { enableReferral: true, pointsPerShipment: '7.99', maxMonthlyReferralPoints: '411.75' };
    fixture.summary = { referralCode: 'RP_TEST_101', totalRewards: '17.99' };
    html = renderToStaticMarkup(<Referral />);
    expectRealSettingsNotCredit(html);
    expect(valueFor(html, '歷史累計回饋（非可用餘額）')).toBe('17');
    expect(html).not.toContain('7.99');
    expect(html).not.toContain('411.75');
    expect(html).not.toContain('17.99');
    expectOrdinaryPolicy(html);
  });
});
