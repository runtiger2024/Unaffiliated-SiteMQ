import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createAgentRewardsService, rankBounds } from "../../../../server/services/agentRewards";
import { createMemoryAgentRewardsStore } from "../../../../server/services/agentRewardsMemory";
import * as D from "../../../../shared/agentRewards";
import { LeaderboardRows } from "./RewardsPresentation";

const ui = vi.hoisted(() => ({
  call: 0,
  nickname: "0912345678",
  buttons: [] as Array<{ children: React.ReactNode; onClick?: () => void }>,
  mutation: vi.fn(async (input: unknown) => ({ state: "CONFIRMED", result: input })),
  send: vi.fn(async (_op: unknown, dispatch: () => Promise<unknown>) => { await dispatch(); return true; }),
}));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => {
    ui.call++;
    const value = ui.call === 12 ? ui.nickname : typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [value, vi.fn()];
  } };
});
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("@/components/UserDashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/ui/input", () => ({ Input: (props: Record<string, unknown>) => React.createElement("input", props) }));
vi.mock("@/components/ui/button", () => ({ Button: (props: { children: React.ReactNode; onClick?: () => void }) => {
  ui.buttons.push(props); return React.createElement("button", null, props.children);
} }));
vi.mock("./useQueryIsolation", () => ({ useAgentQueryIsolation: vi.fn() }));
vi.mock("./useOperation", () => ({ newOperationKey: () => "synthetic_rewards_optout_operation" }));
vi.mock("./useRewardsOperation", () => ({
  useRewardsOperation: () => ({ locked: false, state: {}, send: ui.send, recover: vi.fn() }),
  RewardsOperationNotice: () => null,
}));
vi.mock("./rewardsTrpc", () => {
  const query = { useQuery: () => ({ error: null, isFetching: false, data: undefined, refetch: vi.fn() }) };
  return { rewardsTrpc: { agentRewards: {
    getMyStatus: query, getMyContributions: query, getMyWithdrawals: query, getLeaderboard: query,
    getMyLeaderboardPreference: { useQuery: () => ({ error: null, data: { state: "READY", preference: { optedIn: true, nickname: "好友" } } }) },
    applyWithdrawal: { useMutation: () => ({ mutateAsync: ui.mutation }) },
    saveLeaderboardPreference: { useMutation: () => ({ mutateAsync: ui.mutation }) },
  } } };
});
import { AgentRewardsContent } from "../../pages/dashboard/AgentRewards";

const admin = { id: 99, role: "ADMIN" as const };
const member = { id: 1, role: "MEMBER" as const };
const key = (suffix: string) => `synthetic_rewards_acceptance_${suffix}`;
const earnedAt = "2026-01-15T00:00:00.000Z";
const releasedAt = "2026-02-06T00:00:00.000Z";
function source(ownerId: number, qty: number, suffix: string, overrides: Partial<D.RewardSource> = {}): D.RewardSource {
  return {
    id: `source-${suffix}`, ownerId, customerKey: `opaque-${suffix}`, customerMask: "客戶***A",
    transactionMask: "運費***01", relationKey: `relation-${suffix}`, orderKey: `order-${suffix}`, paymentEventId: `payment-${suffix}`,
    earnedAt, eligiblePeriod: { purchaseId: ownerId, startAt: "2026-01-01T00:00:00.000Z", endAt: "2026-03-01T00:00:00.000Z" },
    eligibility: "ELIGIBLE_COMMISSION", policyRevision: 0, commissionBps: 100, pointValueMoneyCents: 100,
    paidMainShippingMoneyCents: qty * 10000, refundedMainShippingMoneyCents: 0, issuedPointQty: qty, netEarnedPointQty: qty,
    reversedPointQty: 0, recoveryDuePointQty: 0, pendingPointQty: 0, availablePointQty: qty, reservedPointQty: 0, consumedPointQty: 0, paidPointQty: 0,
    deliveryEventId: `delivery-${suffix}`, deliveredAt: releasedAt, releasedAt, observationMs: 0, ...overrides,
  };
}
function fixture() {
  const memory = createMemoryAgentRewardsStore();
  const refunds = new Map<string, D.TrustedRefundEvent>();
  memory.configure(s => {
    s.stage = { enabled: true, financialApproved: true, schemaVersion: 1 };
    // Production requires literal master/child flags in addition to the original financial/schema gates.
    Object.assign(s.stage, { masterEnabled: true, withdrawalEnabled: true, leaderboardEntryEnabled: true, subscriptionReady: true });
    s.ready = true;
    s.config = { ...D.defaultRewardConfig(), policyStartsAt: "2026-01-01T00:00:00.000Z", observationMs: 0, leaderboardEnabled: true };
    s.sources = [source(1, 1000, "a"), source(2, 1000, "b"), source(3, 500, "c")];
    s.preferences = [1, 2, 3].map(id => ({ ownerId: id, optedIn: true, nickname: `好友${id}`, agentKey: `agent-${id}` }));
  });
  const events: D.TrustedRewardEvents = {
    async payment() { throw new Error("NOT_USED"); }, async delivery() { throw new Error("NOT_USED"); },
    async refund(id) { const value = refunds.get(id); if (!value) throw new Error("UNKNOWN_SYNTHETIC_REFUND"); return value; },
    async assertConsume(order, owner, qty) { if (order !== "shipping-synthetic" || owner !== 1 || qty !== 1000) throw new Error("UNTRUSTED_CONSUME"); },
  };
  return { memory, refunds, service: createAgentRewardsService(memory.store, { events, clock: () => new Date("2026-02-10T00:00:00.000Z") }) };
}
const january = { period: "MONTHLY" as const, year: 2026, index: 1, limit: 30 };

describe("02 rewards exact domain acceptance", () => {
  beforeEach(() => { ui.call = 0; ui.buttons = []; ui.nickname = "0912345678"; ui.mutation.mockClear(); ui.send.mockClear(); });
  it("actual Web stop-public button must dispatch optout even with an invalid unsaved nickname", async () => {
    renderToStaticMarkup(<AgentRewardsContent accountId={1} />);
    ui.buttons.find(b => b.children === "停止公開參榜")!.onClick!();
    await Promise.resolve(); await Promise.resolve();
    expect(ui.mutation).toHaveBeenCalledWith({ operationKey: "synthetic_rewards_optout_operation", optedIn: false });
    expect(ui.send).toHaveBeenCalledTimes(1);
  });
  it("actual Web optin button still rejects sensitive nickname before dispatch", async () => {
    renderToStaticMarkup(<AgentRewardsContent accountId={1} />);
    ui.buttons.find(b => b.children === "同意公開參榜")!.onClick!();
    await Promise.resolve();
    expect(ui.mutation).not.toHaveBeenCalled(); expect(ui.send).not.toHaveBeenCalled();
  });
  it("competition ranking is 1,1,3 across pages, and actual presentation preserves server ranks", async () => {
    const { service } = fixture(); const board = await service.getLeaderboard(member, january);
    expect(board.state).toBe("READY");
    expect(board.rows.map(r => r.rank)).toEqual([1, 1, 3]);
    const first = await service.getLeaderboard(member, { ...january, limit: 2 });
    const next = await service.getLeaderboard(member, { ...january, limit: 2, cursor: first.nextCursor! });
    expect(first.rows.map(r => r.rank)).toEqual([1, 1]); expect(next.rows[0].rank).toBe(3);
    const html = renderToStaticMarkup(<LeaderboardRows board={board} />);
    expect(html.match(/第 1 名・好友/g)).toHaveLength(2); expect(html).toContain("第 3 名・好友3"); expect(html).not.toContain("第 2 名・好友3");
  });
  it("optout is absent publicly, self rank remains private, DTO exposes no source/customer/bank identity", async () => {
    const { service } = fixture();
    await service.saveLeaderboardPreference(member, { operationKey: key("optout"), optedIn: false });
    const board = await service.getLeaderboard(member, january);
    expect(board.rows.map(r => r.agentKey)).not.toContain("agent-1"); expect(board.myRank).toEqual({ rank: 1, netEarnedPointQty: 1000, optedIn: false });
    for (const row of board.rows) expect(Object.keys(row).sort()).toEqual(["agentKey", "netEarnedPointQty", "nickname", "rank"]);
    expect(JSON.stringify(board.rows)).not.toMatch(/customer|ownerId|order|subject|bank|availablePointQty/);
    expect(renderToStaticMarkup(<LeaderboardRows board={board} />)).toContain("只本人可見");
  });
  it("spending never lowers rank; later refund updates original month, quarter, year and contribution not refund month", async () => {
    const { service, refunds, memory } = fixture(); const first = await service.getLeaderboard(member, { ...january, limit: 1 });
    await service.consumeShipping(member, { operationKey: key("consume"), orderKey: "shipping-synthetic", pointQty: 1000 });
    expect((await service.getLeaderboard(member, january)).myRank?.netEarnedPointQty).toBe(1000);
    refunds.set("refund-february", { eventId: "refund-february", orderKey: "order-a", occurredAt: "2026-02-09T00:00:00.000Z", kind: "MAIN_SHIPPING_REFUNDED", cumulativeRefundedMainShippingMoneyCents: 10000 });
    await service.adminRecordRefund(admin, { operationKey: key("refund"), eventId: "refund-february" });
    for (const period of ["MONTHLY", "QUARTERLY", "YEARLY"] as const) {
      const board = await service.getLeaderboard(member, { period, year: 2026, index: 1 });
      expect(board.myRank).toMatchObject({ rank: 2, netEarnedPointQty: 999 });
    }
    expect((await service.getLeaderboard(member, { ...january, index: 2 })).myRank).toBe(null);
    const own = await service.getMyContributions(member, { year: 2026, month: 1 });
    expect(own.rows?.[0]).toMatchObject({ earnedAt, netEarnedPointQty: 999, consumedPointQty: 1000, recoveryDuePointQty: 1 });
    const refundedSource = memory.state().sources.find(s => s.id === "source-a")!;
    expect(refundedSource.issuedPointQty).toBe(refundedSource.netEarnedPointQty + refundedSource.reversedPointQty);
    expect(refundedSource.pendingPointQty + refundedSource.availablePointQty + refundedSource.reservedPointQty + refundedSource.consumedPointQty + refundedSource.paidPointQty).toBe(refundedSource.netEarnedPointQty + refundedSource.recoveryDuePointQty);
    expect((await service.getMyContributions(member, { year: 2026, month: 2 })).rows).toEqual([]);
    await expect(service.getLeaderboard(member, { ...january, limit: 1, cursor: first.nextCursor! })).rejects.toThrow("榜單已更新");
  });
  it("pending/gap sources never enter rank, expiry and zero available/spent/paid quantities do not replace net earned", async () => {
    const { service, memory } = fixture(); memory.configure(s => {
      s.sources.push(source(1, 9000, "pending", { pendingPointQty: 9000, availablePointQty: 0, deliveryEventId: null, deliveredAt: null, releasedAt: null }));
      s.sources.push(source(1, 9000, "gap", { eligiblePeriod: null, eligibility: "CONSUME_ONLY" }));
      s.sources[0].availablePointQty = 0; s.sources[0].consumedPointQty = 300; s.sources[0].paidPointQty = 700;
      s.periods = [];
    });
    expect((await service.getLeaderboard(member, january)).myRank).toMatchObject({ rank: 1, netEarnedPointQty: 1000 });
  });
  it("Taipei natural month/quarter/year end is exclusive, including leap-year midnight boundaries", () => {
    expect(rankBounds("MONTHLY", 2024, 2)).toEqual({ startAt: "2024-01-31T16:00:00.000Z", endAt: "2024-02-29T16:00:00.000Z" });
    expect(rankBounds("QUARTERLY", 2026, 4).endAt).toBe("2026-12-31T16:00:00.000Z");
    expect(rankBounds("YEARLY", 2026, 1).endAt).toBe("2026-12-31T16:00:00.000Z");
  });
  it("unknown/disabled/empty actual UI never fabricates money, ranks, prize or customers", async () => {
    const { service, memory } = fixture(); const board = await service.getLeaderboard(member, january);
    expect(renderToStaticMarkup(<LeaderboardRows />)).toContain("待確認");
    expect(renderToStaticMarkup(<LeaderboardRows board={{ ...board, state: "DISABLED" }} />)).toContain("後台關閉");
    memory.configure(s => { s.sources = []; });
    const empty = await service.getLeaderboard(member, january);
    expect(empty).toMatchObject({ state: "READY", rows: [], myRank: null });
    const html = renderToStaticMarkup(<LeaderboardRows board={empty} />);
    expect(html).toContain("本期公開榜目前沒有成績，沒有示範排名。");
    expect(html).toContain("榜單不提供提款權、不增加獎金或保證收入。");
    expect(html).toContain("沒有示範排名"); expect(html).toContain("不增加獎金或保證收入"); expect(html).not.toContain("NT$");
  });
  it("member page binds production namespace queries/mutations, not fixture-only art or static ranks", () => {
    const code = readFileSync(new URL("../../pages/dashboard/AgentRewards.tsx", import.meta.url), "utf8");
    for (const method of ["getMyStatus", "getMyContributions", "getLeaderboard", "getMyLeaderboardPreference", "saveLeaderboardPreference"]) expect(code).toContain(`rewardsTrpc.agentRewards.${method}`);
    expect(code).toContain("<LeaderboardRows board={board.data}"); expect(code).not.toMatch(/agentRewardsFixtures|rank:\s*1/);
  });
});
