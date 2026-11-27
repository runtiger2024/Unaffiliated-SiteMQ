import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  flags: { agentSubscriptionEnabled: true, pointsEnabled: false, agentLeaderboardEnabled: false, agentWithdrawalEnabled: false },
  code: {} as any, rewards: {} as any, referred: {} as any, referrer: {} as any, config: {} as any,
  pending: false, status: null as any,
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 101, memberNo: "SYNTH-MEMBER-101" } }) }));
vi.mock("@/components/UserDashboardLayout", () => ({ default: ({ children }: any) => React.createElement("main", null, children) }));
vi.mock("wouter", () => ({ Link: ({ children, ...props }: any) => React.createElement("a", props, children) }));
vi.mock("@/lib/v402WH/useWHRead", () => ({ useWHSession: () => ({ accountId: 101, epoch: 1 }), useWHRead: () => ({ pending: false, failureKind: null, value: fixture.status }) }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ client: { agentSubscriptions: { getMyStatus: { query: vi.fn() } } } }),
  public: { clientFeatures: { useQuery: () => ({ data: fixture.flags, isError: false }) } },
  referral: {
    getMyCode: { useQuery: () => fixture.code },
    getShareLink: { useQuery: () => ({ data: { code: "SYNTH-MEMBER-101", link: "https://run-piggy.com/?ref=SYNTH-MEMBER-101" } }) },
    myRewards: { useQuery: () => fixture.rewards }, myReferrer: { useQuery: () => fixture.referrer },
    myReferredUsers: { useQuery: () => fixture.referred }, getConfig: { useQuery: () => fixture.config },
    useCode: { useMutation: () => ({ mutate: vi.fn(), isPending: fixture.pending }) },
  },
} }));
import Referral from "../client/src/pages/dashboard/Referral";
function render() { return renderToStaticMarkup(React.createElement(Referral)); }
beforeEach(() => {
  vi.stubGlobal("window", { location: { origin: "https://run-piggy.com" } });
  fixture.code = { data: { memberNo: "SYNTH-MEMBER-101", totalRewards: 17 } };
  fixture.rewards = { data: [] }; fixture.referred = { data: [] }; fixture.referrer = { data: null };
  fixture.config = { data: { enableReferral: true, pointsPerShipment: 7, maxMonthlyReferralPoints: 411 } };
  fixture.pending = false; fixture.status = null;
  fixture.flags = { agentSubscriptionEnabled: true, pointsEnabled: false, agentLeaderboardEnabled: false, agentWithdrawalEnabled: false };
});
afterEach(() => vi.unstubAllGlobals());
describe("batch01 actual invitation page and state-aware layout SSR", () => {
  it("renders live ordered cards rather than a flattened mockup", () => {
    const html = render();
    const labels = ["我的會員編號", "積分摘要", "已推薦好友", "介紹人", "邀請與回饋規則", "推薦回饋紀錄", "我介紹的好友", "重新讀取紀錄"];
    for (let i = 1; i < labels.length; i++) expect(html.indexOf(labels[i])).toBeGreaterThan(html.indexOf(labels[i - 1]));
    expect(html).toContain("invitation-overview"); expect(html).toContain("invitation-stats");
    expect(html).toContain("/manus-storage/invite_friends_mascot_6624cb8f.webp");
    expect(html).not.toMatch(/DEMO-MEMBER|mockup\.png|layers\.svg|<canvas|<iframe/);
    expect(html).toContain("SYNTH-MEMBER-101"); expect(html).toContain("複製會員編號");
  });
  it("known unbound relation renders exactly one labeled one-time field", () => {
    const html = render(); expect(html).toContain('for="referral-member-code"');
    expect(html.match(/id="referral-member-code"/g)).toHaveLength(1);
    expect(html).toContain("只能綁定一次"); expect(html).toContain("不會立即贈點");
  });
  it.each(["loading", "error", "missing", "bound", "disabled", "pending"]) ("%s never offers a second binding form", mode => {
    if (mode === "loading") fixture.referrer = { isLoading: true, data: null };
    if (mode === "error") fixture.referrer = { isError: true, data: null };
    if (mode === "missing") fixture.referrer = { data: undefined };
    if (mode === "bound") fixture.referrer = { data: { name: "合成介紹人", memberNo: "SYNTH-REFERRER" } };
    if (mode === "disabled") fixture.config = { data: { enableReferral: false } };
    if (mode === "pending") fixture.pending = true;
    const html = render(); expect(html).not.toContain('id="referral-member-code"');
    if (mode === "bound") expect(html).toContain("已綁定，不再提供綁定表單");
    if (mode === "pending") expect(html).toContain("綁定處理中");
  });
  it.each(["loading", "error", "missing"]) ("%s rewards are not a fake empty list or zero history", mode => {
    fixture.rewards = mode === "loading" ? { isLoading: true, data: [] } : mode === "error" ? { isError: true, data: [] } : {};
    fixture.code = mode === "error" ? { isError: true, data: { totalRewards: 0 } } : {};
    fixture.referred = mode === "loading" ? { isLoading: true, data: [] } : { isError: true, data: [] };
    const html = render(); expect(html).not.toContain("尚無推薦紀錄"); expect(html).not.toContain("目前尚無已綁定的好友");
    expect(html).not.toContain('class="invitation-stat-number">0</p>'); expect(html).toContain(mode === "loading" ? "正在讀取推薦紀錄" : "推薦紀錄暫時無法讀取");
  });
  it("true empty lists remain explicit and feature gates keep financial routes closed", () => {
    const html = render(); expect(html).toContain("尚無推薦紀錄"); expect(html).toContain("目前尚無已綁定的好友");
    expect(html).not.toContain('href="/dashboard/agent-rewards"'); expect(html).not.toContain('href="/dashboard/private-verification"');
    expect(html).not.toContain('href="/dashboard/wallet"'); expect(html).not.toContain('href="/dashboard/referral"');
    expect(html).toContain("1 點折 1 元"); expect(html).toContain("運費折抵上限 20%"); expect(html).toContain("普通與歷史點永久只折運費");
  });
  it("API records keep integer points and source status in actual DOM", () => {
    fixture.rewards = { data: [{ id: 1, rewardType: "shipment", referredMemberNo: "SYNTH-FRIEND", referredName: "合成好友", status: "pending", points: "12.99", createdAt: "2026-11-01T00:00:00Z" }] };
    const html = render(); expect(html).toContain("invitation-record"); expect(html).toContain("待入帳"); expect(html).toContain("12 點"); expect(html).not.toContain("12.99");
  });
});
