import { describe, expect, it } from "vitest";
import { coinRankingWindow, compareCoinRanking, maskCoinMemberNo, safeRankingInteger } from "./rankingPolicy";
const now = (s: string) => new Date(s);
describe("V2.2 ranking production pure policy", () => {
  it.each([
    ["2026-11-30T15:59:59.999Z", "2026-11", "2026-10-31T16:00:00.000Z", "2026-11-30T16:00:00.000Z"],
    ["2026-11-30T16:00:00.000Z", "2026-12", "2026-11-30T16:00:00.000Z", "2026-12-31T16:00:00.000Z"],
    ["2026-12-31T16:00:00.000Z", "2027-01", "2026-12-31T16:00:00.000Z", "2027-01-31T16:00:00.000Z"],
    ["2028-02-15T00:00:00.000Z", "2028-02", "2028-01-31T16:00:00.000Z", "2028-02-29T16:00:00.000Z"],
  ])("Taipei month at %s", (instant, month, startAt, endAt) => {
    expect(coinRankingWindow({ period: "month" }, now(instant))).toEqual({ period: "month", month, week: null, timezone: "Asia/Taipei", startAt, endAt });
  });
  it.each([
    ["2026-12-13T15:59:59.999Z", "2026-12-07"],
    ["2026-12-13T16:00:00.000Z", "2026-12-14"],
    ["2026-12-20T15:59:59.999Z", "2026-12-14"],
    ["2026-12-20T16:00:00.000Z", "2026-12-21"],
    ["2027-01-01T00:00:00.000Z", "2026-12-28"],
  ])("Monday 00:00 week at %s", (instant, week) => {
    const w = coinRankingWindow({ period: "week" }, now(instant));
    expect(w.week).toBe(week);
    expect(Date.parse(w.endAt!) - Date.parse(w.startAt!)).toBe(7 * 86400000);
    expect(w.month).toBeNull();
  });
  it("all-time has no artificial date; explicit period ignores wall-clock month", () => {
    expect(coinRankingWindow({}, now("2026-12-14T00:00Z"))).toMatchObject({ period: "all", startAt: null, endAt: null, month: null, week: null });
    expect(coinRankingWindow({ period: "week", week: "2026-11-30" })).toMatchObject({ startAt: "2026-11-29T16:00:00.000Z", endAt: "2026-12-06T16:00:00.000Z" });
  });
  it.each([
    { period: "week", week: "2026-12-15" }, { period: "week", week: "2026-02-30" },
    { period: "week", week: "2026-2-02" }, { period: "month", month: "2026-13" },
    { period: "month", month: "2026-00" }, { period: "month", month: "2026-02-01" },
    { period: "all", month: "2026-12" }, { period: "month", week: "2026-12-14" }, { period: "day" },
  ])("rejects invalid and ambiguous filters %j before query", input => expect(() => coinRankingWindow(input as any)).toThrow("COIN_RANKING"));
  it("sorts value, true earliest time, unknown last, stable id; never tied ranks", () => {
    const rows = [
      { id: 9, value: 200, achievedAt: null },
      { id: 5, value: 200, achievedAt: "2026-12-01T00:00:01Z" },
      { id: 4, value: 200, achievedAt: "2026-12-01T00:00:00Z" },
      { id: 3, value: 200, achievedAt: "2026-12-01T00:00:00Z" },
      { id: 1, value: 100, achievedAt: "2026-11-01T00:00:00Z" },
      { id: 99, value: 300, achievedAt: null },
    ].sort(compareCoinRanking);
    expect(rows.map(r => r.id)).toEqual([99, 3, 4, 5, 9, 1]);
    expect(rows.map((_, i) => i + 1)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it.each([["RP12345", "RP***45"], ["RP00001", "RP***01"], ["RP123456", "RP***56"], ["RP1234", "會員***"], ["RP12", "會員***"], ["rp12345", "會員***"], ["RP12345\n", "會員***"], ["本名私人", "會員***"], ["0912345678", "會員***"], [null, "會員***"], ["private@example.invalid", "會員***"]])("masks canonical memberNo %s", (input, expected) => expect(maskCoinMemberNo(input)).toBe(expected));
  it.each([null, undefined, "1.2", "01", "-1", Infinity, NaN, -1, 1.2, Number.MAX_SAFE_INTEGER + 1, {}, "9007199254740992"])("rejects unsafe numeric DTO %s", value => expect(() => safeRankingInteger(value)).toThrow());
  it("preserves exact safe integer pg bigint strings", () => {
    expect(safeRankingInteger("9000000000000")).toBe(9000000000000);
    expect(safeRankingInteger(0)).toBe(0);
  });
});
