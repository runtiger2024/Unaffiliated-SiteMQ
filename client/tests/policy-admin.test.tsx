import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => ({
  rules: null as any,
  shop: null as any,
  tasks: null as any,
  config: null as any,
  list: null as any,
  coinReceipt: vi.fn(),
  membershipReceipt: vi.fn(),
  coinSave: vi.fn(),
  coinReview: vi.fn(),
  coinVerify: vi.fn(),
  coinAllocate: vi.fn(),
  sources: null as any,
  referrals: null as any,
  referralsInput: vi.fn(),
  ledger: null as any,
  summary: null as any,
  profile: null as any,
  ranking: null as any,
  ledgerInput: vi.fn(), rankingInput: vi.fn(), sourcesInput: vi.fn(),
  membershipSave: vi.fn(),
  membershipReview: vi.fn(),
  fresh: vi.fn(),
  role: "admin",
  queryClient: { cancelQueries: vi.fn(), removeQueries: vi.fn() },
  toasts: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    piggyCoins: {
      adminReferralSources: { useQuery: (input: any) => { rpc.referralsInput(input); return rpc.referrals; } },
      summary: { useQuery: () => rpc.summary },
      referralProfile: { useQuery: () => rpc.profile },
      ledger: { useQuery: (input: any) => { rpc.ledgerInput(input); return rpc.ledger; } },
      ranking: { useQuery: (input: any) => { rpc.rankingInput(input); return rpc.ranking; } },
      adminDailySources: { useQuery: (input: any) => { rpc.sourcesInput(input); return rpc.sources; } },
      adminAllocateActivity: { useMutation: () => ({ mutateAsync: rpc.coinAllocate, isPending: false }) },
      rules: { useQuery: () => rpc.rules },
      shop: { useQuery: () => rpc.shop },
      task: {
        useQuery: (input: any) =>
          input?.admin
            ? rpc.tasks
            : { refetch: () => rpc.coinReceipt(input), data: null },
      },
      adminSaveRules: {
        useMutation: () => ({ mutateAsync: rpc.coinSave, isPending: false }),
      },
      adminReview: {
        useMutation: () => ({ mutateAsync: rpc.coinReview, isPending: false }),
      },
      adminVerifyDue: {
        useMutation: () => ({ mutateAsync: rpc.coinVerify, isPending: false }),
      },
    },
    businessMembership: {
      adminConfig: { useQuery: () => rpc.config },
      adminApplications: { useQuery: () => rpc.list },
      operationReceipt: {
        useQuery: (input: any) => ({
          refetch: () => rpc.membershipReceipt(input),
        }),
      },
      saveConfig: { useMutation: () => ({ mutateAsync: rpc.membershipSave }) },
      review: { useMutation: () => ({ mutateAsync: rpc.membershipReview }) },
    },
  },
}));
vi.mock("@/_core/hooks/useAuth", async () => {
  const React = await import("react");
  const session = await import("@/lib/v402W0/session");
  return {
    useAuth: () => {
      const scope = React.useSyncExternalStore(
        session.subscribeWebSession,
        session.getWebSession
      );
      return {
        user: scope.accountId ? { id: scope.accountId, role: rpc.role } : null,
        sessionScope: scope,
        refresh: rpc.fresh,
        error: null,
      };
    },
  };
});
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => rpc.queryClient,
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("@/components/BusinessMembershipLifecycleAdmin", () => ({
  BusinessMembershipLifecycleAdmin: () => (
    <section data-testid="original-lifecycle">會員期間與核款流程</section>
  ),
}));
vi.mock("@/components/BusinessMembershipActions", () => ({
  MembershipApplicationNotice: () => null,
}));
vi.mock("sonner", () => ({ toast: rpc.toasts }));
import AdminPiggyCoins, {
  coinAdminStorageKey,
} from "@/pages/admin/AdminPiggyCoins";
import { BusinessMembershipAdmin } from "@/pages/admin/BusinessMembershipAdmin";
import { emptyMembershipConfig } from "../../shared/businessMembership";
import { getWebSession, resetWebSession } from "@/lib/v402W0/session";
const query = (data: any) => ({
  data,
  error: null,
  isLoading: false,
  isFetching: false,
  refetch: vi.fn(async () => ({ data, error: null })),
});
let root: Root, container: HTMLDivElement;
const text = () => container.textContent ?? "";
const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find(
    b => b.textContent === label
  )!;
const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 15; i++) await Promise.resolve();
  });
};
const mount = async (node: React.ReactNode) => {
  await act(async () => root.render(node));
  await flush();
};
const click = async (label: string) => {
  const b = button(label);
  expect(b, label).toBeTruthy();
  await act(async () => b.click());
  await flush();
};
const input = (id: string) =>
  container.querySelector<HTMLInputElement>(`#${id}`)!;
const fill = async (id: string, value: string) => {
  const e = input(id);
  expect(e, id).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    )!.set!.call(e, value);
    e.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await flush();
};
const check = async (id: string) => {
  await act(async () => input(id).click());
  await flush();
};
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => (resolve = r));
  return { promise, resolve };
};
const future = "2099-01-02T12:30",
  futureISO = "2099-01-02T04:30:00.000Z";
const membershipKey = "runpiggy_membership_admin_receipt_v1_11";
beforeEach(async () => {
  vi.clearAllMocks();
  await resetWebSession(11);
  rpc.role = "admin";
  sessionStorage.clear();
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  rpc.fresh.mockResolvedValue({ data: { id: 11, role: "admin" }, error: null });
  rpc.rules = query({
    revision: 1,
    enabled: false,
    effectiveAt: null,
    activities: [
      { id: "threads_post", enabled: true, coins: 1000, periods: 3 },
    ],
    dailyRewards: null,
    newcomer: { registrationVouchers: null },
  });
  rpc.shop = query({ items: [] });
  rpc.sources = query({ items: [] });
  rpc.referrals = query({ items: [] });
  rpc.ledger = query({ items: [] });
  rpc.summary = query({ balanceCoins: 0 });
  rpc.profile = query({ code: "RP000011" });
  rpc.ranking = query({ items: [], total: 0 });
  rpc.tasks = query({
    items: [
      {
        id: "synthetic-task",
        activityId: "threads_post",
        status: "PENDING",
        evidence: "人工核實",
        periodsPaid: 0,
        periods: 3,
        nextDueAt: null,
      },
    ],
  });
  rpc.config = query({ version: 0, config: { ...emptyMembershipConfig } });
  rpc.list = query([]);
  rpc.coinReceipt.mockResolvedValue({
    data: { state: "UNKNOWN" },
    error: null,
  });
  rpc.membershipReceipt.mockResolvedValue({
    data: {
      state: "UNKNOWN",
      kind: "CONFIG",
      operationKey: "original_key_123456789",
    },
    error: null,
  });
  rpc.coinSave.mockResolvedValue({
    state: "CONFIRMED",
    receiptId: "synthetic-receipt",
    revision: 2,
  });
  rpc.membershipSave.mockImplementation(async (p: any) => ({
    state: "CONFIRMED",
    kind: "CONFIG",
    operationKey: p.operationKey,
    result: { version: 1, config: p.config },
  }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
describe("小豬幣普通設定控件與原流程", () => {
  it("首次未配置為 OFF，原 JSON、人工核實仍存在，新券及日常固定規則唯讀", async () => {
    await mount(<AdminPiggyCoins />);
    expect(text()).toContain("小豬幣基本功能 · 關閉");
    expect(text()).toContain("新會員免費券 · 關閉");
    expect(text()).toContain("日常回饋 · 關閉");
    expect(text()).toContain("5 張各 NT$100");
    expect(text()).toContain("無使用期限");
    expect(text()).toContain("基本運費 3%");
    expect(container.querySelector("#coin-config")).toBeTruthy();
    expect(button("核實通過／發首期")).toBeTruthy();
    expect(input("coin-newcomerVouchers-date").disabled).toBe(false);
    expect(container.querySelectorAll('input[id^="coin-master-"],input[id^="coin-newcomerVouchers-"],input[id^="coin-dailyRewards-"]').length).toBe(6);
    expect(container.querySelectorAll('input[id^="coin-master-"],input[id^="coin-newcomerVouchers-"],input[id^="coin-dailyRewards-"],input[id^="coin-ambassador-"]').length).toBe(8);
  });
  it.each([
    ["master", "小豬幣基本功能"],
    ["newcomerVouchers", "新會員免費券"],
    ["dailyRewards", "日常回饋"],
  ] as const)(
    "%s 無需 JSON 可獨立保存，台灣日期轉 ISO，保留最新完整 revision",
    async (kind, title) => {
      await mount(<AdminPiggyCoins />);
      await check(`coin-${kind}-enabled`);
      await fill(`coin-${kind}-date`, future);
      const latest = {
        ...rpc.rules.data,
        revision: 7,
        activities: [{ id: "latest_activity" }],
        dailyRewards: {
          version: 2,
          enabled: false,
          effectiveAt: "2030-01-01T00:00:00.000Z",
        },
        newcomer: {
          registrationVouchers: {
            version: 1,
            enabled: false,
            effectiveAt: null,
          },
        },
      };
      rpc.rules.refetch.mockResolvedValue({ data: latest, error: null });
      if (kind === "dailyRewards") {
        latest.dailyRewards.effectiveAt = null as any;
      }
      await click(`保存${title}`);
      expect(rpc.coinSave).toHaveBeenCalledTimes(1);
      const p = rpc.coinSave.mock.calls[0][0];
      expect(p.expectedRevision).toBe(7);
      expect(p.activities).toEqual(latest.activities);
      expect(p.requestId).toMatch(/^admin-coins:/);
      expect(
        kind === "master"
          ? { enabled: p.enabled, effectiveAt: p.effectiveAt }
          : p[kind]
      ).toEqual({ enabled: true, effectiveAt: futureISO });
      if (kind !== "master") expect(p.enabled).toBe(false);
      expect(sessionStorage.getItem(coinAdminStorageKey(11))).toBeNull();
    }
  );
  it("原日期讀回台灣時間且不可變更，顯示關閉／未生效／已生效", async () => {
    rpc.rules.data = {
      ...rpc.rules.data,
      enabled: true,
      effectiveAt: "2099-01-02T04:30:00.000Z",
      newcomer: {
        registrationVouchers: {
          enabled: true,
          effectiveAt: "2020-01-01T00:00:00.123Z",
        },
      },
      dailyRewards: { enabled: false, effectiveAt: "2020-01-01T00:00:00.000Z" },
    };
    rpc.rules.refetch.mockResolvedValue({ data: rpc.rules.data, error: null });
    await mount(<AdminPiggyCoins />);
    expect(input("coin-master-date").value).toBe(future);
    expect(input("coin-master-date").disabled).toBe(true);
    expect(input("coin-newcomerVouchers-date").value).toBe(
      "2020-01-01T08:00:00.123"
    );
    expect(text()).toContain("小豬幣基本功能 · 未生效");
    expect(text()).toContain("新會員免費券 · 已生效");
    expect(text()).toContain("日常回饋 · 關閉");
    await check("coin-newcomerVouchers-enabled");
    await click("保存新會員免費券");
    expect(rpc.coinSave.mock.calls[0][0].newcomerVouchers).toEqual({
      enabled: false,
      effectiveAt: "2020-01-01T00:00:00.123Z",
    });
  });
  it("空白／過去／無效日期禁止發送及保存 requestId", async () => {
    await mount(<AdminPiggyCoins />);
    await check("coin-master-enabled");
    await click("保存小豬幣基本功能");
    await fill("coin-master-date", "2020-01-02T12:00");
    await click("保存小豬幣基本功能");
    await fill("coin-master-date", "2099-02-30T12:00");
    await click("保存小豬幣基本功能");
    expect(rpc.coinSave).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
    expect(rpc.toasts.error).toHaveBeenCalled();
  });
  it("UNKNOWN 持久化僅 requestId/kind/accountId，重整自動查原 key、不換 key、不重送，確認後才解鎖", async () => {
    rpc.coinSave.mockRejectedValue(Error("timeout"));
    await mount(<AdminPiggyCoins />);
    await click("保存新會員免費券");
    const saved = JSON.parse(sessionStorage.getItem(coinAdminStorageKey(11))!);
    expect(Object.keys(saved).sort()).toEqual([
      "accountId",
      "kind",
      "requestId",
    ]);
    expect(button("保存日常回饋").disabled).toBe(true);
    await act(async () => root.unmount());
    root = createRoot(container);
    await mount(<AdminPiggyCoins />);
    expect(rpc.coinReceipt).toHaveBeenCalledWith({
      requestId: saved.requestId,
    });
    await click("查詢原請求收據");
    expect(rpc.coinSave).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(coinAdminStorageKey(11))).toBeTruthy();
    rpc.coinReceipt.mockResolvedValue({
      data: {
        state: "CONFIRMED",
        receipt: {
          state: "CONFIRMED",
          receiptId: "receipt-found",
          revision: 2,
        },
      },
      error: null,
    });
    await click("查詢原請求收據");
    expect(button("已核對確認收據，解除操作鎖")).toBeTruthy();
    await click("已核對確認收據，解除操作鎖");
    expect(sessionStorage.getItem(coinAdminStorageKey(11))).toBeNull();
  });
  it("同步雙擊與跨表單 singleflight；原人工活動 UNKNOWN 同樣鎖住新設定", async () => {
    const wait = deferred<any>();
    rpc.coinSave.mockReturnValue(wait.promise);
    await mount(<AdminPiggyCoins />);
    await act(async () => {
      button("保存日常回饋").click();
      button("保存新會員免費券").click();
      button("保存日常回饋").click();
    });
    await flush();
    expect(rpc.coinSave).toHaveBeenCalledTimes(1);
    await act(async () => wait.resolve({ state: "UNKNOWN" }));
    await flush();
    expect(button("保存新會員免費券").disabled).toBe(true);
    expect(button("核實通過／發首期").disabled).toBe(true);
  });
  it("已有原人工活動 pending 保留、不重送且查原收據", async () => {
    sessionStorage.setItem(
      coinAdminStorageKey(11),
      JSON.stringify({
        requestId: "original:review:12345",
        kind: "adminReview",
        accountId: 11,
      })
    );
    await mount(<AdminPiggyCoins />);
    expect(rpc.coinReceipt).toHaveBeenCalledWith({
      requestId: "original:review:12345",
    });
    expect(button("保存日常回饋").disabled).toBe(true);
    expect(rpc.coinReview).not.toHaveBeenCalled();
    expect(rpc.coinSave).not.toHaveBeenCalled();
  });
  it("fresh auth 拒絕、帳號切換及 late response 不解除舊帳鎖", async () => {
    await mount(<AdminPiggyCoins />);
    rpc.fresh.mockResolvedValueOnce({
      data: { id: 11, role: "user" },
      error: null,
    });
    await click("保存日常回饋");
    expect(rpc.coinSave).not.toHaveBeenCalled();
    const wait = deferred<any>();
    rpc.coinSave.mockReturnValue(wait.promise);
    await click("保存日常回饋");
    const raw = sessionStorage.getItem(coinAdminStorageKey(11));
    await act(async () => resetWebSession(12));
    await act(async () =>
      wait.resolve({ state: "CONFIRMED", receiptId: "late", revision: 2 })
    );
    await flush();
    expect(sessionStorage.getItem(coinAdminStorageKey(11))).toBe(raw);
    expect(getWebSession().accountId).toBe(12);
    expect(rpc.toasts.success).not.toHaveBeenCalled();
  });
  it("損壞 session 鎖 fail closed", async () => {
    sessionStorage.setItem(coinAdminStorageKey(11), "bad-json");
    await mount(<AdminPiggyCoins />);
    expect(button("保存日常回饋").disabled).toBe(true);
    expect(rpc.coinSave).not.toHaveBeenCalled();
  });
  it("JSON stale revision 不發送，普通設定不改 JSON 草稿", async () => {
    await mount(<AdminPiggyCoins />);
    await click("載入目前設定到編輯器");
    const area = container.querySelector<HTMLTextAreaElement>("#coin-config")!;
    expect(JSON.parse(area.value).expectedRevision).toBe(1);
    rpc.rules.refetch.mockResolvedValue({
      data: { ...rpc.rules.data, revision: 2 },
      error: null,
    });
    await click("保存規則");
    expect(rpc.coinSave).not.toHaveBeenCalled();
    await click("保存日常回饋");
    expect(JSON.parse(area.value).expectedRevision).toBe(1);
  });
  it("基本功能綁定原活動兌換推薦，新券與 daily 獨立；日常推薦不乘會員倍率", async () => {
    await mount(<AdminPiggyCoins />);
    expect(text()).not.toContain("小豬幣總開關");
    expect(text()).toContain("控制原活動、兌換與推薦");
    expect(text()).toContain("新會員免費券、日常回饋及推廣大使申請獨立啟用");
    expect(text()).toContain("日常推薦固定 0.5%／1%，不疊乘會員推薦倍率");
    expect(button("保存小豬幣基本功能")).toBeTruthy();
    expect(button("保存規則")).toBeTruthy();
  });
});
describe("商業會員精確普通表單、日期與原收據", () => {
  it("台幣元／%／倍精確轉分及 bps，空白保持 null，保存讀回", async () => {
    await mount(<BusinessMembershipAdmin />);
    expect(text()).toContain("年費（台幣元）");
    expect(
      container.querySelector('[data-testid="original-lifecycle"]')
    ).toBeTruthy();
    await fill("membership-annualFeeCents", "1234元56分");
    await fill("membership-spendingThresholdCents", "9000元1分");
    await fill("membership-discountBps", "0.5");
    await fill("membership-referralMultiplierBps", "1.2345");
    await click("保存至伺服器新版本");
    const p = rpc.membershipSave.mock.calls[0][0];
    expect(p.expectedVersion).toBe(0);
    expect(p.config).toMatchObject({
      annualFeeCents: 123456,
      spendingThresholdCents: 900001,
      discountBps: 50,
      referralMultiplierBps: 12345,
      validityDays: null,
      effectiveAt: null,
    });
    expect(input("membership-annualFeeCents").value).toBe("1234元56分");
    expect(input("membership-referralMultiplierBps").value).toBe("1.2345");
    expect(text()).toContain("服務端設定版本：1");
    expect(sessionStorage.getItem(membershipKey)).toBeNull();
  });
  it.each([
    ["annualFeeCents", "1.001"],
    ["discountBps", "0.005"],
    ["referralMultiplierBps", "1.00001"],
    ["validityDays", "1.5"],
    ["annualFeeCents", "-1"],
    ["annualFeeCents", "1e3"],
  ])("%s 非法小數保留輸入並拒絕保存，不靜默 round", async (name, value) => {
    await mount(<BusinessMembershipAdmin />);
    await fill(`membership-${name}`, value);
    expect(input(`membership-${name}`).value).toBe(value);
    expect(button("保存至伺服器新版本").disabled).toBe(true);
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave).not.toHaveBeenCalled();
  });
  it("legacy enabled 無日期仍讀回，保存新版本需補日期；原有效日期 immutable", async () => {
    rpc.config.data = {
      version: 3,
      config: {
        ...emptyMembershipConfig,
        enabled: true,
        revision: "legacy",
        annualFeeCents: 120000,
        spendingThresholdCents: 0,
        discountBps: 50,
        referralMultiplierBps: 10000,
        validityDays: 365,
        spendingLookbackDays: 365,
        spendingBasis: "DELIVERED_SHIPMENT_PAID_TOTAL_V1",
        termsText: "條款",
      },
    };
    await mount(<BusinessMembershipAdmin />);
    expect(input("membership-effectiveAt").disabled).toBe(false);
    expect(button("保存至伺服器新版本").disabled).toBe(true);
    await fill("membership-effectiveAt", future);
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave.mock.calls[0][0].config.effectiveAt).toBe(
      futureISO
    );
    expect(input("membership-effectiveAt").disabled).toBe(true);
    expect(input("membership-effectiveAt").value).toBe(future);
  });
  it("UNKNOWN session 原 operationKey 自動查詢，singleflight 不換 key", async () => {
    rpc.membershipSave.mockRejectedValue(Error("unknown"));
    await mount(<BusinessMembershipAdmin />);
    await click("保存至伺服器新版本");
    const p = JSON.parse(sessionStorage.getItem(membershipKey)!);
    expect(Object.keys(p).sort()).toEqual([
      "accountId",
      "kind",
      "operationKey",
    ]);
    await act(async () => root.unmount());
    root = createRoot(container);
    await mount(<BusinessMembershipAdmin />);
    expect(rpc.membershipReceipt).toHaveBeenCalledWith({
      kind: "CONFIG",
      operationKey: p.operationKey,
    });
    expect(button("保存至伺服器新版本").disabled).toBe(true);
    await click("查原操作收據");
    expect(rpc.membershipSave).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(membershipKey)).toBeTruthy();
  });
  it("fresh auth 跨表單併發及 late response，不寫舊 session UI/receipt", async () => {
    const wait = deferred<any>();
    rpc.membershipSave.mockReturnValue(wait.promise);
    await mount(<BusinessMembershipAdmin />);
    await act(async () => {
      button("保存至伺服器新版本").click();
      button("保存至伺服器新版本").click();
    });
    await flush();
    expect(rpc.membershipSave).toHaveBeenCalledTimes(1);
    const p = JSON.parse(sessionStorage.getItem(membershipKey)!);
    await act(async () => resetWebSession(null));
    await act(async () =>
      wait.resolve({
        state: "CONFIRMED",
        kind: "CONFIG",
        operationKey: p.operationKey,
        result: { version: 1, config: { ...emptyMembershipConfig } },
      })
    );
    await flush();
    expect(sessionStorage.getItem(membershipKey)).toBeTruthy();
    expect(text()).toBe("");
    expect(rpc.membershipReview).not.toHaveBeenCalled();
  });
  it("清空已有金額保存 null、不套舊值，讀回不覆寫尚未保存草稿", async () => {
    rpc.config.data.config.annualFeeCents = 120055;
    await mount(<BusinessMembershipAdmin />);
    expect(input("membership-annualFeeCents").value).toBe("1200元55分");
    await fill("membership-annualFeeCents", "");
    await fill("membership-discountBps", "0.75");
    rpc.config.refetch.mockResolvedValue({
      data: {
        version: 7,
        config: { ...emptyMembershipConfig, discountBps: 999 },
      },
      error: null,
    });
    await click("重新讀取（保留草稿）");
    expect(input("membership-discountBps").value).toBe("0.75");
    await click("保存至伺服器新版本");
    expect(
      rpc.membershipSave.mock.calls[0][0].config.annualFeeCents
    ).toBeNull();
    expect(rpc.membershipSave.mock.calls[0][0].config.discountBps).toBe(75);
  });
  it("錯 kind/key 或 CONFIG 無 result 的確認收據不能解除鎖；fresh 非 admin 不發送", async () => {
    await mount(<BusinessMembershipAdmin />);
    rpc.fresh.mockResolvedValueOnce({
      data: { id: 11, role: "user" },
      error: null,
    });
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave).not.toHaveBeenCalled();
    rpc.membershipSave.mockImplementation(async (p: any) => ({
      state: "CONFIRMED",
      kind: "CONFIG",
      operationKey: p.operationKey,
    }));
    await click("保存至伺服器新版本");
    const p = JSON.parse(sessionStorage.getItem(membershipKey)!);
    expect(button("保存至伺服器新版本").disabled).toBe(true);
    rpc.membershipReceipt.mockResolvedValue({
      data: {
        state: "CONFIRMED",
        kind: "REVIEW",
        operationKey: p.operationKey,
        result: { version: 1, config: emptyMembershipConfig },
      },
      error: null,
    });
    await click("查原操作收據");
    expect(sessionStorage.getItem(membershipKey)).toBeTruthy();
    rpc.membershipReceipt.mockResolvedValue({
      data: {
        state: "CONFIRMED",
        kind: "CONFIG",
        operationKey: p.operationKey,
        result: {
          version: 1,
          config: { ...emptyMembershipConfig, effectiveAt: null },
        },
      },
      error: null,
    });
    await click("查原操作收據");
    expect(sessionStorage.getItem(membershipKey)).toBeNull();
  });
  it("年費門檻一般整數按元換分，原欄位與可調折扣倍率仍在", async () => {
    await mount(<BusinessMembershipAdmin />);
    expect(input("membership-annualFeeCents").inputMode).toBe("numeric");
    expect(input("membership-spendingThresholdCents").inputMode).toBe(
      "numeric"
    );
    expect(input("membership-discountBps").inputMode).toBe("decimal");
    expect(input("membership-referralMultiplierBps").inputMode).toBe("decimal");
    expect(input("membership-discountBps").disabled).toBe(false);
    await fill("membership-annualFeeCents", "3600");
    await fill("membership-spendingThresholdCents", "9000");
    await fill("membership-discountBps", "0.75");
    await fill("membership-referralMultiplierBps", "1.2345");
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave.mock.calls[0][0].config).toMatchObject({
      annualFeeCents: 360000,
      spendingThresholdCents: 900000,
      discountBps: 75,
      referralMultiplierBps: 12345,
    });
    expect(input("membership-annualFeeCents").value).toBe("3600");
    expect(input("membership-spendingThresholdCents").value).toBe("9000");
  });
  it("舊非整元在原 Input 精確讀回 101元1分，未修改保存不 round", async () => {
    rpc.config.data.config.annualFeeCents = 10101;
    rpc.config.data.config.spendingThresholdCents = 12345;
    await mount(<BusinessMembershipAdmin />);
    expect(input("membership-annualFeeCents").value).toBe("101元1分");
    expect(input("membership-spendingThresholdCents").value).toBe("123元45分");
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave.mock.calls[0][0].config).toMatchObject({
      annualFeeCents: 10101,
      spendingThresholdCents: 12345,
    });
    await fill("membership-annualFeeCents", "123元45分");
    await fill("membership-spendingThresholdCents", "101元1分");
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave.mock.calls[1][0].config).toMatchObject({
      annualFeeCents: 12345,
      spendingThresholdCents: 10101,
    });
  });
  it.each([
    ["annualFeeCents", "123.45"],
    ["spendingThresholdCents", "3600.00"],
    ["annualFeeCents", "101元100分"],
    ["spendingThresholdCents", "101元1.5分"],
    ["annualFeeCents", "90071992547409元92分"],
  ])("%s 金額格式 %s 拒絕保存並可修正回精確元分", async (name, value) => {
    await mount(<BusinessMembershipAdmin />);
    await fill(`membership-${name}`, value);
    expect(input(`membership-${name}`).value).toBe(value);
    expect(button("保存至伺服器新版本").disabled).toBe(true);
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave).not.toHaveBeenCalled();
    await fill(`membership-${name}`, "101元1分");
    expect(button("保存至伺服器新版本").disabled).toBe(false);
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave.mock.calls[0][0].config[name]).toBe(10101);
  });
  it.each([
    ["0元1分", 1],
    ["0元99分", 99],
    ["1", 100],
    ["1元1分", 101],
  ])("原年費 Input cents 邊界 %s 精確保存 %s 分", async (raw, cents) => {
    await mount(<BusinessMembershipAdmin />);
    await fill("membership-annualFeeCents", raw);
    await click("保存至伺服器新版本");
    expect(rpc.membershipSave.mock.calls[0][0].config.annualFeeCents).toBe(
      cents
    );
    expect(input("membership-annualFeeCents").value).toBe(raw);
    expect(input("membership-annualFeeCents").value).not.toContain(".");
  });
  it("業務說明清楚區分可調會員折扣、原推薦倍率和固定 daily，不顯技術代號", async () => {
    await mount(<BusinessMembershipAdmin />);
    expect(text()).toContain("運費減免仍可在後台調整");
    expect(text()).toContain("推薦倍率僅適用原小豬幣推薦政策");
    expect(text()).toContain("新版日常推薦固定 0.5%／1%，不疊乘會員推薦倍率");
    expect(text()).toContain("空白數值代表未設定");
    expect(text()).not.toMatch(
      /COIN_V1|POINTS|\bnull\b|Parent owns|Namespace parent|根據要求|候選/
    );
  });
});
