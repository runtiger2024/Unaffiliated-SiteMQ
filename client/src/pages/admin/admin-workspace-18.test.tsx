import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AdminRefundCompletionContent } from "@/pages/admin/AdminPaymentRefundCompletion";
import {
  RefundApprovalConfirmation,
  RefundSelectedWork,
  originalRefundStateLabel,
  parseOriginalPaymentId,
  parseRefundMoney,
  reviewRefundApproval,
  type RefundApprovalDraft,
  type RefundApprovalSnapshot,
} from "@/components/admin/workspace-18-refund";

const api = vi.hoisted(() => ({ snapshot: vi.fn(), approve: vi.fn(), query: vi.fn(), confirm: vi.fn(), receipt: vi.fn() }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ paymentRefundCompletion: { invalidate: vi.fn(), adminOperationReceipt: { fetch: api.receipt } } }),
  paymentRefundCompletion: {
    adminSnapshot: { useQuery: api.snapshot },
    adminApprovePartial: { useMutation: () => ({ mutateAsync: api.approve }) },
    adminQueryUnknown: { useMutation: () => ({ mutateAsync: api.query }) },
    adminConfirmAccepted: { useMutation: () => ({ mutateAsync: api.confirm }) },
  },
} }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ cancelQueries: vi.fn(), removeQueries: vi.fn() }) }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));
vi.mock("@/lib/v402W0/session", () => ({ registerWebSessionCleaner: vi.fn(() => vi.fn()) }));

const snapshot: RefundApprovalSnapshot = {
  paymentId: 52,
  shipmentRevision: 9,
  approvalAllowed: true,
  remainingMoneyCents: 100000,
  remainingMainMoneyCents: 80000,
  units: [{ unitId: "箱甲", cashCents: 50000 }, { unitId: "箱乙", cashCents: 30000 }],
};
const draft: RefundApprovalDraft = { amount: "300", main: "200", evidence: "原退款案件 A52", allocation: { 箱甲: "200", 箱乙: "0" } };

describe("第18單元：先找原退款與整頁核對", () => {
  it("真React頁面先搜尋原付款，不預設查案、不掛長表單、不核准或確認退款", () => {
    api.snapshot.mockReturnValue({ data: undefined, error: null, isFetching: false, refetch: vi.fn() });
    const markup = renderToStaticMarkup(<AdminRefundCompletionContent accountId={7} />);
    expect(markup).toContain("先找原付款與退款");
    expect(markup).toContain("原付款編號");
    expect(markup).not.toContain("其中主運費");
    expect(markup).not.toContain("保存這筆部分退款批准");
    expect(api.snapshot).toHaveBeenCalledWith({ paymentId: 0 }, { enabled: false, retry: false });
    expect(api.approve).not.toHaveBeenCalled();
    expect(api.query).not.toHaveBeenCalled();
    expect(api.confirm).not.toHaveBeenCalled();
    expect(api.receipt).not.toHaveBeenCalled();
  });
  it("原付款只能為正安全整數，不將空白、零或不可靠編號送到原query", () => {
    expect(parseOriginalPaymentId("52")).toBe(52);
    for (const value of ["", "0", "-1", "1.2", " 52", "9007199254740992"]) expect(parseOriginalPaymentId(value)).toBeNull();
  });
  it("金額保留精確分，不以空白猜零", () => {
    expect(parseRefundMoney("12.34")).toBe(1234);
    expect(parseRefundMoney("0")).toBe(0);
    for (const value of ["", "-1", "1.001", "1e2", "90071992547410"]) expect(() => parseRefundMoney(value)).toThrow();
  });
  it("沿原付款、父單版本、主運費、明確逐箱與依據產生核對，不產生操作key", () => {
    expect(reviewRefundApproval(snapshot, draft)).toEqual({ paymentId: 52, expectedShipmentRevision: 9, amountMoneyCents: 30000, mainMoneyCents: 20000, evidenceReference: "原退款案件 A52", units: [{ unitId: "箱甲", cashCents: 20000 }] });
    expect(snapshot.units?.[0].cashCents).toBe(50000);
    expect(draft.allocation.箱乙).toBe("0");
  });
  it("空白箱分配即使合計可猜也拒絕，不平均分配", () => {
    expect(() => reviewRefundApproval(snapshot, { ...draft, allocation: { 箱甲: "200" } })).toThrow("空白不是零");
    expect(() => reviewRefundApproval(snapshot, { ...draft, allocation: { 箱甲: "100", 箱乙: "0" } })).toThrow("合計");
  });
  it("不得用其他箱的餘額補本箱超退", () => {
    expect(() => reviewRefundApproval(snapshot, { ...draft, amount: "600", main: "600", allocation: { 箱甲: "600", 箱乙: "0" } })).toThrow("本箱剩餘");
  });
  it("只核准原部分退款，不接受全額、零、非整元、主運費及其他費用超退", () => {
    expect(() => reviewRefundApproval(snapshot, { ...draft, amount: "1000" })).toThrow("小於");
    expect(() => reviewRefundApproval(snapshot, { ...draft, amount: "0" })).toThrow("大於零");
    expect(() => reviewRefundApproval(snapshot, { ...draft, amount: "300.01" })).toThrow("整數元");
    expect(() => reviewRefundApproval(snapshot, { ...draft, main: "301" })).toThrow("主運費");
    expect(() => reviewRefundApproval(snapshot, { ...draft, amount: "900", main: "801" })).toThrow("主運費");
    expect(() => reviewRefundApproval(snapshot, { ...draft, amount: "500", main: "100" })).toThrow("其他費用");
  });
  it("未知、不允許核准或沒有原版本的快照都不能核准", () => {
    for (const change of [{ approvalAllowed: false }, { remainingMoneyCents: null }, { remainingMainMoneyCents: null }, { shipmentRevision: null }]) {
      expect(() => reviewRefundApproval({ ...snapshot, ...change }, draft)).toThrow("不重送");
    }
  });
  it("沒有保障沿原空units契約，不造終包；依據仍須明確", () => {
    expect(reviewRefundApproval({ ...snapshot, units: null }, draft).units).toEqual([]);
    expect(() => reviewRefundApproval(snapshot, { ...draft, evidence: " " })).toThrow("審核依據");
    expect(() => reviewRefundApproval(snapshot, { ...draft, evidence: "甲".repeat(2001) })).toThrow("2000");
  });
  it("真React整頁核對呈現包含零分配及原資料，核准不等於退刷或入帳", () => {
    const review = reviewRefundApproval(snapshot, draft);
    const markup = renderToStaticMarkup(<RefundApprovalConfirmation review={review} originalUnits={snapshot.units} />);
    expect(markup).toContain("這筆部分退款的保存核對");
    expect(markup).toContain("NT$300</dd>");
    expect(markup).toContain("箱甲");
    expect(markup).toContain("箱乙");
    expect(markup).toContain("箱乙：NT$0</p>");
    expect(markup).toContain("原退款案件 A52");
    expect(markup).toContain("不執行退刷");
    expect(markup).toContain("銀行入帳仍需另行核對");
  });
});

describe("第18單元：工作選擇與原結果安全呈現", () => {
  it.each(["review", "result"] as const)("%s 選中才可互動，另一份內容仍掛載 hidden/inert，不自動送出", active => {
    const onSelect = vi.fn(), writer = vi.fn();
    const markup = renderToStaticMarkup(<RefundSelectedWork active={active} onSelect={onSelect} review={<input aria-label="原金額草稿" defaultValue="300" />} result={<button onClick={writer}>只讀原操作收據</button>} />);
    expect(markup).toContain("原金額草稿");
    expect(markup).toContain('value="300"');
    expect(markup).toContain("只讀原操作收據");
    const panels = markup.match(/<section[^>]*data-admin-work-panel="[^"]+"/g) ?? [];
    expect(panels).toHaveLength(2);
    for (const id of ["review", "result"]) {
      const panel = panels.find(value => value.includes(`data-admin-work-panel="${id}"`))!;
      expect(panel.includes("hidden")).toBe(id !== active);
      expect(panel.includes("inert")).toBe(id !== active);
    }
    expect(onSelect).not.toHaveBeenCalled();
    expect(writer).not.toHaveBeenCalled();
  });
  it("未明退款保持鎖定；受理不是銀行入帳", () => {
    expect(originalRefundStateLabel("UNKNOWN")).toContain("保持鎖定");
    expect(originalRefundStateLabel("DISPATCHING")).toContain("查詢原結果");
    expect(originalRefundStateLabel("SUCCESS")).toBe("已受理，銀行入帳待核對");
    expect(originalRefundStateLabel("SOMETHING_NEW")).toContain("SOMETHING_NEW");
  });
});
