import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_CLIENT_FEATURE_FLAGS, mergeClientFeatureConfig, parseClientFeatureFlags } from "./services/clientFeatureFlags";
import { createSessionManager } from "../../app/src/auth/session";
import { createHomeController } from "../../app/src/lib/engagement/home";
import { createEngagementApi } from "../../app/src/lib/engagement/api";
import type { AppTransport } from "../../app/src/api/transport";

// public.clientFeatures -> getClientFeatureFlags -> parseClientFeatureFlags 的逐 key 契約。
// 舊家具／社群維持 !== false；付款／點數及六個新增功能必須明確啟用。
const SAFE_MEMBER_FEATURE_FLAGS = {
  agentSubscriptionEnabled: false,
  agentLeaderboardEnabled: false,
  agentWithdrawalEnabled: false,
  inviteCampaignEnabled: false,
  seaExpressQuoteEnabled: false,
  transportProtectionServiceEnabled: false,
  pointsEnabled: false,
  walletEnabled: false,
  furnitureEnabled: true,
  communityEnabled: true,
};

describe("V310：跨平台會員功能旗標", () => {
  it("缺少設定或無效設定時，家具／社群維持啟用，錢包／點數與新功能安全預設關閉", () => {
    // 匯出常數仍保留歷史 wallet=true；真正會員 API 的 parser 不採該舊預設。
    expect({ ...DEFAULT_CLIENT_FEATURE_FLAGS, walletEnabled: false }).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
    expect(parseClientFeatureFlags(null)).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
    expect(parseClientFeatureFlags("not-json")).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
  });

  it("僅明確 false 才應停用家具／社群，避免舊設定意外關閉這兩個功能", () => {
    expect(parseClientFeatureFlags(JSON.stringify({ walletEnabled: false, furnitureEnabled: true, communityEnabled: false }))).toEqual({ ...SAFE_MEMBER_FEATURE_FLAGS, walletEnabled: false, furnitureEnabled: true, communityEnabled: false });
    expect(parseClientFeatureFlags({ value: { furnitureEnabled: false } })).toEqual({ ...SAFE_MEMBER_FEATURE_FLAGS, walletEnabled: false, furnitureEnabled: false, communityEnabled: true });
    expect(parseClientFeatureFlags({ furnitureEnabled: "false", communityEnabled: "false" })).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
  });

  it("錢包／點數逐 key 要求 literal true，點數另須 transferEnabled，不改家具／社群舊規則", () => {
    for (const value of [undefined, null, false, "true", 1, {}]) {
      expect(parseClientFeatureFlags({ walletEnabled: value, pointsEnabled: value, transferEnabled: true })).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
    }
    expect(parseClientFeatureFlags({ walletEnabled: true })).toEqual({ ...SAFE_MEMBER_FEATURE_FLAGS, walletEnabled: true });
    for (const transferEnabled of [undefined, false, "true", 1]) {
      expect(parseClientFeatureFlags({ pointsEnabled: true, transferEnabled })).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
    }
    expect(parseClientFeatureFlags({ pointsEnabled: true, transferEnabled: true, walletEnabled: false })).toEqual({ ...SAFE_MEMBER_FEATURE_FLAGS, pointsEnabled: true });
  });

  it("六個新功能逐 key 只接受 literal true，不泛改其他舊 key", () => {
    const keys = ["agentSubscriptionEnabled", "agentLeaderboardEnabled", "agentWithdrawalEnabled", "inviteCampaignEnabled", "seaExpressQuoteEnabled", "transportProtectionServiceEnabled"] as const;
    for (const key of keys) {
      for (const value of [undefined, null, false, "true", 1, {}]) {
        const config = { agentSubscriptionEnabled: true, [key]: value };
        const expected = { ...SAFE_MEMBER_FEATURE_FLAGS, agentSubscriptionEnabled: key !== "agentSubscriptionEnabled" };
        expect(parseClientFeatureFlags(config)).toEqual(expected);
      }
      expect(parseClientFeatureFlags({ value: JSON.stringify({ agentSubscriptionEnabled: true, [key]: true }) })).toEqual({ ...SAFE_MEMBER_FEATURE_FLAGS, agentSubscriptionEnabled: true, [key]: true });
    }
  });

  it("單數 agentSubscriptionEnabled 是唯一 master；OFF／stringtrue 即使準備旗標全 true 仍不開子入口", () => {
    // prep keys 對照 agentSubscriptionRules／agentRewardsStore／agentRewardBusinessBridge。
    // 複數 subscriptions 是拒絕提升權限的未知舊 key，不是可啟用 master。
    const prepared = { agentLeaderboardEnabled: true, agentWithdrawalEnabled: true, agentSubscriptionsEnabled: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1, agentRewardsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, agentRewardBusinessBridgeApproved: true };
    for (const agentSubscriptionEnabled of [undefined, false, "true"]) {
      expect(parseClientFeatureFlags({ ...prepared, agentSubscriptionEnabled })).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
    }
    expect(parseClientFeatureFlags({ ...prepared, agentSubscriptionEnabled: true })).toEqual({ ...SAFE_MEMBER_FEATURE_FLAGS, agentSubscriptionEnabled: true, agentLeaderboardEnabled: true, agentWithdrawalEnabled: true });
  });

  it("V312：管理端切換單一功能時必須保留 feature_config 既有欄位", () => {
    const contentRouterSource = readFileSync(resolve(process.cwd(), "server/routers/admin/content.ts"), "utf8");
    const legacyRouterSource = readFileSync(resolve(process.cwd(), "server/routers/admin/index.ts"), "utf8");
    expect(contentRouterSource).toContain("mergeClientFeatureConfig");
    expect(legacyRouterSource).toContain("mergeClientFeatureConfig");
    const existing = { onlinePaymentsEnabled: false, ecpayEnabled: false, pricing: { cap: 20 }, agentSubscriptionEnabled: false, furnitureEnabled: true };
    expect(mergeClientFeatureConfig({ value: JSON.stringify(existing) }, { furnitureEnabled: false })).toEqual({ ...existing, furnitureEnabled: false });
  });

  it("V319：已停用錢包時，客戶端首頁不得發送錢包請求或以單一摘要失敗遮蔽會員首頁", async () => {
    // 舊 piggy-mobile-full 不存在；以下直接執行本輪公開 app 真首頁引用的 controller/API。
    const homeSource = readFileSync(resolve(process.cwd(), "../app/app/index.tsx"), "utf8");
    const controllerSource = readFileSync(resolve(process.cwd(), "../app/src/lib/engagement/home.ts"), "utf8");
    const nativeSource = readFileSync(resolve(process.cwd(), "../app/src/lib/engagement/native.ts"), "utf8");
    expect(homeSource).toContain("createHomeController({ api: engagementApi");
    expect(nativeSource).toContain("engagementApi = createEngagementApi(transport)");
    expect(controllerSource).toContain("Promise.allSettled");
    // setHasPartialData 的等價安全展示：失敗摘要待更新，不遮蔽 ready 會員／公開入口。
    expect(homeSource).toContain("state.summary[m.key] ?? '待更新'");
    expect(homeSource).toContain("快速任務");
    expect(parseClientFeatureFlags({ walletEnabled: false })).toEqual(SAFE_MEMBER_FEATURE_FLAGS);
    const calls: string[] = [];
    const config = { rates: { categories: {}, categoryOrder: [] }, lineOfficialUrl: "https://line.me/R/ti/p/test" };
    const dispatch = async <T,>(path: string): Promise<T> => {
      calls.push(path);
      if (/wallet/i.test(path)) throw new Error("WALLET_REQUEST_FORBIDDEN");
      if (path === "calculator.config") return config as T;
      if (path === "mall.config") return { enabled: true } as T;
      if (path === "notifications.unreadCount") return { unreadCount: 2 } as T;
      if (path.startsWith("/api/v1/shipments?")) throw new Error("單一集運摘要 fixture 失敗");
      if (path.startsWith("/api/v1/packages?")) return { data: [], total: 0 } as T;
      throw new Error(`UNEXPECTED_HOME_REQUEST:${path}`);
    };
    const forbidden = async (): Promise<never> => { calls.push("FORBIDDEN_MUTATION_OR_REFRESH"); throw new Error("HOME_WRITE_FORBIDDEN"); };
    // 只注入正式 API 工廠支援的資料 transport；真 parser/controller/API 都未 mock。
    const transport: AppTransport = { queryTrpc: dispatch, requestRest: dispatch, mutateTrpc: forbidden, refresh: forbidden };
    const owner = createSessionManager();
    const home = createHomeController({ api: createEngagementApi(transport), owner, me: async () => ({ id: 310, name: "測試會員" }), preference: async () => "packages", onChange: () => {} });
    try {
      await expect(home.refresh()).resolves.toBeUndefined();
      expect(calls.filter(path => /wallet/i.test(path))).toHaveLength(0);
      expect(calls).not.toContain("FORBIDDEN_MUTATION_OR_REFRESH");
      expect(calls).toContain("calculator.config");
      expect(calls).toContain("notifications.unreadCount");
      expect(calls).toContain("/api/v1/shipments?page=1&limit=100&sort=updated_desc");
      const packageQueries = calls.filter(path => path.startsWith("/api/v1/packages?"));
      expect(packageQueries).toHaveLength(3);
      const readyQueries = packageQueries.map(path => new URL(path, 'https://fixture.invalid').searchParams).filter(params => params.get('quickFilter') === 'ready_to_ship');
      expect(readyQueries).toHaveLength(1);
      expect(readyQueries[0].has('status')).toBe(false);
      expect(home.getSnapshot()).toMatchObject({ account: "ready", profile: { id: 310, name: "測試會員" }, config, configStale: false, mallEnabled: true, loading: false, unread: 2, unreadStale: false, preference: "packages", error: "", summary: { pendingWarehouse: 0, pendingPayment: null, transporting: null, ongoing: null }, metrics: { pendingInfo: { value: 0, status: "ready" }, readyToShip: { value: 0, status: "ready" } } });
    } finally {
      home.dispose();
    }
  });
});
