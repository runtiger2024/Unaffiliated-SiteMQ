export type RankingPeriod = "all" | "month" | "week";
export type RankingWindow = {
  period: RankingPeriod; month: string | null; week: string | null;
  timezone: "Asia/Taipei"; startAt: string | null; endAt: string | null;
};
const DAY = 86400000;
const OFFSET = 8 * 3600000;
const dateKey = (n: number) => new Date(n).toISOString().slice(0, 10);
/** Taipei uses UTC+08 with no DST for the supported years; half-open [start,end). */
export function coinRankingWindow(input: { period?: RankingPeriod; month?: string; week?: string }, now = new Date()): RankingWindow {
  if (!Number.isFinite(now.getTime())) throw new Error("COIN_RANKING_CLOCK_INVALID");
  const period = input.period ?? "all";
  if (!["all", "month", "week"].includes(period)) throw new Error("COIN_RANKING_PERIOD_INVALID");
  if ((input.month !== undefined && period !== "month") || (input.week !== undefined && period !== "week")) throw new Error("COIN_RANKING_PERIOD_FILTER_INVALID");
  const local = new Date(now.getTime() + OFFSET);
  if (period === "all") return { period, month: null, week: null, timezone: "Asia/Taipei", startAt: null, endAt: null };
  if (period === "month") {
    const month = input.month ?? local.toISOString().slice(0, 7);
    if (!/^(?:20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("COIN_RANKING_MONTH_INVALID");
    const [y, m] = month.split("-").map(Number);
    return { period, month, week: null, timezone: "Asia/Taipei", startAt: new Date(Date.UTC(y, m - 1, 1) - OFFSET).toISOString(), endAt: new Date(Date.UTC(y, m, 1) - OFFSET).toISOString() };
  }
  const week = input.week ?? dateKey(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - ((local.getUTCDay() + 6) % 7) * DAY);
  if (!/^(?:20|21)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(week)) throw new Error("COIN_RANKING_WEEK_INVALID");
  const start = Date.parse(`${week}T00:00:00.000Z`);
  if (dateKey(start) !== week || new Date(start).getUTCDay() !== 1) throw new Error("COIN_RANKING_WEEK_MONDAY_REQUIRED");
  return { period, month: null, week, timezone: "Asia/Taipei", startAt: new Date(start - OFFSET).toISOString(), endAt: new Date(start + 7 * DAY - OFFSET).toISOString() };
}
/** The only alias source is canonical users.memberNo, never a name or free-text profile.
 * Keep two trailing digits only when at least three other digits are hidden. */
export function maskCoinMemberNo(value: unknown): string {
  return typeof value === "string" && /^RP\d{5,14}$/.test(value) ? `RP***${value.slice(-2)}` : "會員***";
}
export function safeRankingInteger(value: unknown): number {
  if (typeof value !== "number" && !(typeof value === "string" && /^(0|[1-9]\d*)$/.test(value))) throw new Error("COIN_RANKING_VALUE_INVALID");
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("COIN_RANKING_VALUE_INVALID");
  return n;
}
/** Reference ordering for policy tests; SQL uses timestamp precision without rounding. */
export function compareCoinRanking(a: { value: number; achievedAt: string | null; id: number }, b: { value: number; achievedAt: string | null; id: number }): number {
  const value = safeRankingInteger(b.value) - safeRankingInteger(a.value);
  if (value) return value;
  if (a.achievedAt !== b.achievedAt) {
    if (a.achievedAt === null) return 1;
    if (b.achievedAt === null) return -1;
    const delta = Date.parse(a.achievedAt) - Date.parse(b.achievedAt);
    if (!Number.isFinite(delta)) throw new Error("COIN_RANKING_TIME_INVALID");
    if (delta) return delta;
  }
  return a.id - b.id;
}
