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
      adminAllocateActivity: {
        useMutation: () => ({ mutateAsync: vi.fn(() => { throw Error('UNEXPECTED_AMBASSADOR_ALLOCATION'); }), isPending: false }),
      },
      ledger: { useQuery: () => ({ data: { items: [] }, error: null, isFetching: false, refetch: vi.fn() }) },
      adminReferralSources: { useQuery: () => ({ data: { items: [] }, error: null, isFetching: false, refetch: vi.fn() }) },
      summary: { useQuery: () => ({ data: { balanceCoins: 0 }, error: null, isFetching: false, refetch: vi.fn() }) },
      referralProfile: { useQuery: () => ({ data: { code: 'RP000011' }, error: null, isFetching: false, refetch: vi.fn() }) },
      adminDailySources: { useQuery: () => ({ data: { items: [], total: 0 }, error: null, isFetching: false, refetch: vi.fn() }) },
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
describe("ambassador independent admin entry",()=>{
 it("normal form saves only ambassador activation while keeping basic OFF and other policies",async()=>{rpc.rules.data.ambassador={version:1,enabled:false,effectiveAt:null,launchCoins:10000,periods:1};rpc.rules.data.dailyRewards={enabled:false,effectiveAt:null};await mount(<AdminPiggyCoins/>);expect(text()).toContain("推廣大使申請設定");expect(text()).toContain("10,000 幣");await check("coin-ambassador-enabled");await fill("coin-ambassador-date",future);await click("保存推廣大使申請");expect(rpc.coinSave).toHaveBeenCalledTimes(1);expect(rpc.coinSave.mock.calls[0][0]).toMatchObject({enabled:false,effectiveAt:null,ambassador:{enabled:true,effectiveAt:futureISO},dailyRewards:{enabled:false,effectiveAt:null}});expect(rpc.coinReview).not.toHaveBeenCalled();});
 it("dedicated review entry hides other activities and submits original adminReview",async()=>{rpc.tasks.data.items.push({id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",activityId:"ambassador_launch",status:"PENDING",evidence:"本人原創作品",phrase:"PIGGYQA",wordCount:500,durationSeconds:null,periodsPaid:0,periods:1,nextDueAt:null});await mount(<AdminPiggyCoins/>);await click("推廣大使申請審核");expect(text()).toContain("PIGGYQA");expect(text()).toContain("文章字數：500");expect(text()).not.toContain("synthetic-task");await act(async()=>{const e=container.querySelector("#coin-evidence")!;Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,"value")!.set!.call(e,"人工查驗本人原創及字數");e.dispatchEvent(new window.Event("input",{bubbles:true}));});await flush();await click("核實通過／發首期");expect(rpc.coinReview).toHaveBeenCalledWith(expect.objectContaining({submissionId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",decision:"APPROVE",evidence:"人工查驗本人原創及字數"}));});
});
