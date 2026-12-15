export type AdminRankingRequest = { kind: 'wealth' | 'ambassador'; period: 'all' | 'month' | 'week'; month?: string; week?: string; page: number; pageSize: number };
export type AdminRanking = { items: { rank: number; memberNo: string; avatarUrl: string | null; value: number }[]; total: number; startAt: string | null; endAt: string | null };
const OFFSET = 8 * 3600000, DAY = 86400000;
export function adminRankingRequest(kind: AdminRankingRequest['kind'], period: AdminRankingRequest['period'], page: number, now = new Date()): AdminRankingRequest {
  const local = new Date(now.getTime() + OFFSET);
  return { kind, period, page, pageSize: 6, ...(period === 'month' ? { month: local.toISOString().slice(0, 7) } : period === 'week' ? { week: new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - (local.getUTCDay() + 6) % 7 * DAY).toISOString().slice(0, 10) } : {}) };
}
export function safeAdminRankingAvatar(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 2048 && /^https:\/\/profile\.line-scdn\.net\/[A-Za-z0-9_-]+(?:\/(?:large|small))?$/.test(value) ? value : null;
}
export function parseAdminRanking(raw: unknown, request: AdminRankingRequest): AdminRanking {
  const x = raw as Record<string, any>;
  const integer = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  let startAt: string | null = null, endAt: string | null = null;
  if (request.period === 'month') {
    const [year, month] = request.month!.split('-').map(Number);
    startAt = new Date(Date.UTC(year, month - 1, 1) - OFFSET).toISOString();
    endAt = new Date(Date.UTC(year, month, 1) - OFFSET).toISOString();
  } else if (request.period === 'week') {
    const start = Date.parse(request.week! + 'T00:00:00Z') - OFFSET;
    startAt = new Date(start).toISOString(); endAt = new Date(start + 7 * DAY).toISOString();
  }
  const basis = request.kind === 'ambassador' ? 'QUALIFIED_DIRECT_BINDINGS' : request.period === 'all' ? 'AVAILABLE_BALANCE' : 'PERIOD_NET_CREDITS';
  if (!x || x.automatic !== true || x.timezone !== 'Asia/Taipei' || x.period !== request.period || x.month !== (request.month ?? null) || x.week !== (request.week ?? null) || x.startAt !== startAt || x.endAt !== endAt || x.valueBasis !== basis || x.page !== request.page || x.pageSize !== request.pageSize || !integer(x.total) || !Array.isArray(x.items) || x.items.length !== Math.min(request.pageSize, Math.max(0, x.total - (request.page - 1) * request.pageSize))) throw Error('榜單資料未確認，請重新讀取。');
  let previous = Number.MAX_SAFE_INTEGER;
  const items = x.items.map((entry: any, index: number) => {
    const value = request.kind === 'ambassador' ? entry?.referrals : entry?.coins;
    if (!entry || entry.rank !== (request.page - 1) * request.pageSize + index + 1 || typeof entry.maskedMemberNo !== 'string' || !/^(?:RP\*{3}\d{2}|會員\*{3})$/.test(entry.maskedMemberNo) || !integer(value) || value > previous) throw Error('榜單資料未確認，請重新讀取。');
    previous = value;
    return { rank: entry.rank, memberNo: entry.maskedMemberNo, avatarUrl: safeAdminRankingAvatar(entry.avatarUrl), value };
  });
  return { items, total: x.total, startAt, endAt };
}
