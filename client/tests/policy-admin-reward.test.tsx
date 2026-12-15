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
  ledgerInput: vi.fn(),
  rankingInput: vi.fn(),
  sourcesInput: vi.fn(),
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
      adminReferralSources: {
        useQuery: (input: any) => {
          rpc.referralsInput(input);
          return rpc.referrals;
        },
      },
      summary: { useQuery: () => rpc.summary },
      referralProfile: { useQuery: () => rpc.profile },
      ledger: {
        useQuery: (input: any) => {
          rpc.ledgerInput(input);
          return rpc.ledger;
        },
      },
      ranking: {
        useQuery: (input: any) => {
          rpc.rankingInput(input);
          return rpc.ranking;
        },
      },
      adminDailySources: {
        useQuery: (input: any) => {
          rpc.sourcesInput(input);
          return rpc.sources;
        },
      },
      adminAllocateActivity: {
        useMutation: () => ({
          mutateAsync: rpc.coinAllocate,
          isPending: false,
        }),
      },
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
        session.getWebSession,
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
    (b) => b.textContent === label,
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
      "value",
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
  const promise = new Promise<T>((r) => (resolve = r));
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
      {
        id: "threads_post",
        title: "Threads 貼文",
        enabled: true,
        coins: 1000,
        periods: 3,
        verifiedEvent: "ADMIN_EXTERNAL_POST_VERIFIED",
        platform: "threads",
      },
      {
        id: "answer",
        title: "回答問題",
        enabled: true,
        coins: 20,
        periods: 1,
        verifiedEvent: "ADMIN_ANSWER_VERIFIED",
        platform: "manual",
      },
    ],
    dailyRewards: null,
    newcomer: { registrationVouchers: null },
  });
  rpc.shop = query({
    items: [
      {
        id: "freight_100",
        title: "運費券",
        costCoins: 1000,
        stock: 20,
        enabled: true,
        kind: "VOUCHER",
        fulfillment: "CHECKOUT",
        benefit: { moneyCents: 10000, scope: "shipment" },
      },
    ],
  });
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

const fillArea = async (id: string, value: string) => {
  const e = container.querySelector<HTMLTextAreaElement>(`#${id}`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(e, value);
    e.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await flush();
};
describe("活動與回饋管理一般入口", () => {
  it("活動普通表單使用原保存 API、最新版本與保留其他獨立政策", async () => {
    rpc.rules.data.dailyRewards = {
      enabled: true,
      effectiveAt: "2026-12-01T00:00:00.000Z",
    };
    rpc.rules.refetch.mockResolvedValue({ data: rpc.rules.data, error: null });
    await mount(<AdminPiggyCoins />);
    await click("編輯活動：回答問題");
    await fill("coin-activity-coins", "30");
    await click("保存活動設定");
    expect(rpc.coinSave).toHaveBeenCalledTimes(1);
    expect(rpc.coinSave.mock.calls[0][0]).toMatchObject({
      expectedRevision: 1,
      enabled: false,
      dailyRewards: { enabled: true },
      activities: [
        { id: "threads_post", coins: 1000, periods: 3 },
        { id: "answer", coins: 30 },
      ],
    });
    expect(rpc.coinSave.mock.calls[0][0]).not.toHaveProperty("shop");
  });
  it("固定貼文每期與期數不可改；空核實事件與超過回答上限不送出", async () => {
    await mount(<AdminPiggyCoins />);
    await click("編輯活動：Threads 貼文");
    expect(input("coin-activity-coins").disabled).toBe(true);
    expect(input("coin-activity-periods").disabled).toBe(true);
    await fill("coin-activity-event", "");
    await click("保存活動設定");
    expect(rpc.coinSave).not.toHaveBeenCalled();
    await click("編輯活動：回答問題");
    await fill("coin-activity-coins", "51");
    await click("保存活動設定");
    expect(rpc.coinSave).not.toHaveBeenCalled();
    expect(text()).toContain("上限為 50 幣");
  });
  it("兌換普通表單精確轉元分，不覆蓋其他目錄且先重新核對", async () => {
    await mount(<AdminPiggyCoins />);
    await click("編輯兌換品項：運費券");
    await fill("coin-catalog-money", "101元1分");
    await fill("coin-catalog-stock", "18");
    await click("保存兌換品項");
    expect(rpc.shop.refetch).toHaveBeenCalled();
    expect(rpc.coinSave).toHaveBeenCalledTimes(1);
    expect(rpc.coinSave.mock.calls[0][0].shop).toEqual([
      {
        ...rpc.shop.data.items[0],
        stock: 18,
        benefit: { moneyCents: 10101, scope: "shipment" },
      },
    ]);
    expect(rpc.coinSave.mock.calls[0][0].dailyRewards).toEqual({
      enabled: false,
      effectiveAt: null,
    });
  });
  it("版本更新及目錄讀取失敗拒絕保存，不生成原請求鎖", async () => {
    await mount(<AdminPiggyCoins />);
    await click("編輯活動：回答問題");
    rpc.rules.refetch.mockResolvedValue({
      data: { ...rpc.rules.data, revision: 2 },
      error: null,
    });
    await click("保存活動設定");
    expect(rpc.coinSave).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
    rpc.rules.refetch.mockResolvedValue({ data: rpc.rules.data, error: null });
    await click("編輯兌換品項：運費券");
    rpc.shop.refetch.mockResolvedValue({
      data: rpc.shop.data,
      error: Error("unavailable"),
    });
    await click("保存兌換品項");
    expect(rpc.coinSave).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });
  it("一般表單 UNKNOWN 共用原鎖，跨表單禁止重送，查原收據才解除", async () => {
    rpc.coinSave.mockRejectedValue(Error("response lost"));
    await mount(<AdminPiggyCoins />);
    await click("編輯活動：回答問題");
    await click("保存活動設定");
    const p = JSON.parse(sessionStorage.getItem(coinAdminStorageKey(11))!);
    expect(p.kind).toBe("adminSaveRules");
    expect(button("保存新會員免費券").disabled).toBe(true);
    expect(button("保存活動設定").disabled).toBe(true);
    await click("查詢原請求收據");
    expect(rpc.coinSave).toHaveBeenCalledTimes(1);
    expect(rpc.coinReceipt).toHaveBeenCalledWith({ requestId: p.requestId });
  });
  it("活動預留選原來源、重讀來源、沿原 API，不傳入前端成本或倍率", async () => {
    const basis = "11111111-1111-4111-8111-111111111111";
    rpc.sources = query({
      items: [
        {
          basisReceiptId: basis,
          result: {
            sourceKey: "shipment:100",
            capCents: 3000,
            basis: { budgetMainCents: 100000 },
          },
        },
      ],
    });
    rpc.coinAllocate.mockResolvedValue({
      state: "CONFIRMED",
      receiptId: "allocation-receipt",
      snapshot: { userId: 20, commitmentKey: "activity:answer:001" },
      basisReceiptId: basis,
      costCents: 200,
      usedCents: 400,
      capCents: 3000,
    });
    await mount(<AdminPiggyCoins />);
    await fill("coin-allocation-user", "20");
    await click("查詢原運費來源");
    await click("選擇原來源：shipment:100");
    await click("預留活動：回答問題");
    await fill("coin-allocation-key", "activity:answer:001");
    await fillArea("coin-evidence", "人工核實原來源");
    await click("確認預留全部期數成本");
    expect(rpc.sources.refetch).toHaveBeenCalled();
    expect(rpc.coinAllocate.mock.calls[0][0]).toMatchObject({
      userId: 20,
      activityId: "answer",
      basisReceiptId: basis,
      commitmentKey: "activity:answer:001",
      evidence: "人工核實原來源",
    });
    expect(Object.keys(rpc.coinAllocate.mock.calls[0][0]).sort()).toEqual([
      "activityId",
      "basisReceiptId",
      "commitmentKey",
      "evidence",
      "requestId",
      "userId",
    ]);
    expect(text()).toContain("活動成本預留已確認，尚未發幣");
    expect(sessionStorage.length).toBe(0);
  });
  it("活動預留 UNKNOWN 原 kind 可以重整恢復且不得盲重送", async () => {
    sessionStorage.setItem(
      coinAdminStorageKey(11),
      JSON.stringify({
        accountId: 11,
        kind: "adminAllocateActivity",
        requestId: "admin-coins:original-allocate",
      }),
    );
    await mount(<AdminPiggyCoins />);
    expect(rpc.coinReceipt).toHaveBeenCalledWith({
      requestId: "admin-coins:original-allocate",
    });
    expect(
      button("保存活動設定")?.disabled ?? button("新增活動").disabled,
    ).toBe(true);
    expect(rpc.coinAllocate).not.toHaveBeenCalled();
  });
  it("本人流水實際 render 查原 API，收入篩選不變更；榜單連到 canonical 設定", async () => {
    rpc.ledger = query({
      items: [
        {
          id: "ledger-1",
          kind: "REFERRAL",
          deltaCoins: 20,
          balanceCoins: 120,
          createdAt: "2026-12-01T00:00:00.000Z",
          businessKey: "referral:shipment:100",
        },
      ],
    });
    await mount(<AdminPiggyCoins />);
    expect(text()).toContain("直接推薦回饋 · +20 幣");
    // 榜單姓名／完整 RP／unsafe avatar 與 week/month/page 安全斷言已搬至
    // admin-ranking-consolidation.test.tsx 的 canonical Panel 真 DOM 測試。
    expect(container.querySelector('a[href="/admin/settings#ranking"]')).toBeTruthy();
    expect(rpc.rankingInput).not.toHaveBeenCalled();
    expect(
      container.querySelector('[href="/admin/member-levels"]'),
    ).toBeTruthy();
    await click("收入");
    expect(rpc.ledgerInput).toHaveBeenLastCalledWith({
      type: "income",
      limit: 100,
    });
    expect(rpc.coinSave).not.toHaveBeenCalled();
    expect(rpc.coinAllocate).not.toHaveBeenCalled();
  });
  it("讀取錯誤不顯示快取流水或空資料假零；核實錯誤不出作業按钮", async () => {
    rpc.ledger = {
      ...query({
        items: [{ id: "stale", deltaCoins: 9999, balanceCoins: 9999 }],
      }),
      error: Error("unavailable"),
    };
    // 榜單 stale/error 與切帳 late-response 封鎖由 canonical 真 DOM 測試保全。
    rpc.tasks.error = Error("unavailable");
    await mount(<AdminPiggyCoins />);
    expect(text()).not.toContain("9999");
    expect(rpc.rankingInput).not.toHaveBeenCalled();
    expect(text()).not.toContain("目前沒有任務資料");
    expect(button("核實通過／發首期")).toBeUndefined();
  });
  it("非管理員不渲染本域操作", async () => {
    rpc.role = "user";
    await mount(<AdminPiggyCoins />);
    expect(text()).toContain("請以管理員身分登入");
    expect(button("新增活動")).toBeUndefined();
    expect(rpc.sourcesInput).not.toHaveBeenCalled();
  });
});

describe("推薦來源原帳查核", () => {
  it("只讀原來源、零幣已核實與待發分開，依狀態查原 API", async () => {
    rpc.referrals = query({
      items: [
        {
          shipmentId: 100,
          paymentId: 200,
          ownerId: 11,
          customerId: 20,
          status: "AWARDED",
          ordinal: 1,
          coins: 0,
          policyVersion: "DAILY_FIXED",
          paidAt: "2026-12-01T00:00:00.000Z",
        },
        {
          shipmentId: 101,
          paymentId: 201,
          ownerId: 11,
          customerId: 20,
          status: "PENDING",
          coins: null,
        },
      ],
    });
    await mount(<AdminPiggyCoins />);
    expect(text()).toContain("已核實第 1 筆，0 幣");
    expect(text()).toContain("原來源待完成核實，尚未發放");
    await click("推薦已核實");
    expect(rpc.referralsInput).toHaveBeenLastCalledWith({
      status: "AWARDED",
      limit: 100,
    });
    expect(rpc.coinReview).not.toHaveBeenCalled();
    expect(rpc.coinSave).not.toHaveBeenCalled();
  });
});

describe("活動預留失敗防護", () => {
  it("原來源重讀失敗不送出也不生成操作鎖", async () => {
    const basis = "11111111-1111-4111-8111-111111111111";
    rpc.sources = query({
      items: [
        {
          basisReceiptId: basis,
          result: {
            sourceKey: "shipment:100",
            capCents: 3000,
            basis: { budgetMainCents: 100000 },
          },
        },
      ],
    });
    await mount(<AdminPiggyCoins />);
    await fill("coin-allocation-user", "20");
    await click("查詢原運費來源");
    await click("選擇原來源：shipment:100");
    await click("預留活動：回答問題");
    await fill("coin-allocation-key", "activity:answer:001");
    await fillArea("coin-evidence", "人工核實原來源");
    rpc.sources.refetch.mockResolvedValue({
      data: rpc.sources.data,
      error: Error("failed"),
    });
    await click("確認預留全部期數成本");
    expect(rpc.coinAllocate).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
    await fill("coin-allocation-user", "21");
    expect(button("確認預留全部期數成本").disabled).toBe(true);
  });
  it("切帳後預留 late response 不解除原帳鎖或顯示舊帳資料", async () => {
    const basis = "11111111-1111-4111-8111-111111111111";
    rpc.sources = query({
      items: [
        {
          basisReceiptId: basis,
          result: {
            sourceKey: "shipment:100",
            capCents: 3000,
            basis: { budgetMainCents: 100000 },
          },
        },
      ],
    });
    const wait = deferred<any>();
    rpc.coinAllocate.mockReturnValue(wait.promise);
    await mount(<AdminPiggyCoins />);
    await fill("coin-allocation-user", "20");
    await click("查詢原運費來源");
    await click("選擇原來源：shipment:100");
    await click("預留活動：回答問題");
    await fill("coin-allocation-key", "activity:answer:001");
    await fillArea("coin-evidence", "人工核實原來源");
    await click("確認預留全部期數成本");
    const raw = sessionStorage.getItem(coinAdminStorageKey(11));
    expect(raw).toBeTruthy();
    await act(async () => resetWebSession(12));
    await act(async () =>
      wait.resolve({
        state: "CONFIRMED",
        receiptId: "late",
        snapshot: { userId: 20, commitmentKey: "activity:answer:001" },
        basisReceiptId: basis,
        costCents: 200,
        usedCents: 400,
        capCents: 3000,
      }),
    );
    await flush();
    expect(sessionStorage.getItem(coinAdminStorageKey(11))).toBe(raw);
    expect(text()).not.toContain("活動成本預留已確認，尚未發幣");
    expect(rpc.toasts.success).not.toHaveBeenCalled();
  });
});

// 下拉只更新原 read；UNKNOWN 原操作仍須走原收據核對入口。
it("本人推薦下拉保月份收入 filter、零幣與 UNKNOWN 原鎖，不自動查收據或重送", async () => {
  const raw = JSON.stringify({ accountId: 11, kind: "adminAllocateActivity", requestId: "admin-coins:original-pull-unknown" });
  sessionStorage.setItem(coinAdminStorageKey(11), raw);
  await mount(<AdminPiggyCoins />);
  expect(rpc.coinReceipt).toHaveBeenCalledWith({ requestId: "admin-coins:original-pull-unknown" });
  const receiptCount = rpc.coinReceipt.mock.calls.length, freshCount = rpc.fresh.mock.calls.length;
  await fill("coin-ledger-month", "2026-12"); await click("收入");
  const card = [...container.querySelectorAll('[data-slot="card"]')].find(e => e.textContent?.includes("本人收支流水"))!;
  await act(async () => {
    for (const [kind, y] of [["touchstart", 100], ["touchmove", 190], ["touchend", 190]] as const) {
      const event = new window.Event(kind, { bubbles: true }); Object.defineProperty(event, "touches", { value: kind === "touchend" ? [] : [{ clientY: y }] }); card.dispatchEvent(event);
    }
  });
  await flush();
  for (const q of [rpc.ledger, rpc.referrals, rpc.summary, rpc.profile]) expect(q.refetch).toHaveBeenCalledTimes(1);
  expect(rpc.ledgerInput).toHaveBeenLastCalledWith({ month: "2026-12", type: "income", limit: 100 });
  expect(input("coin-ledger-month").value).toBe("2026-12"); expect(text()).toContain("本人可用小豬幣：0 幣");
  expect(sessionStorage.getItem(coinAdminStorageKey(11))).toBe(raw); expect(button("保存新會員免費券").disabled).toBe(true);
  expect(rpc.coinReceipt).toHaveBeenCalledTimes(receiptCount); expect(rpc.fresh).toHaveBeenCalledTimes(freshCount);
  expect(rpc.coinSave).not.toHaveBeenCalled(); expect(rpc.coinAllocate).not.toHaveBeenCalled();
});
