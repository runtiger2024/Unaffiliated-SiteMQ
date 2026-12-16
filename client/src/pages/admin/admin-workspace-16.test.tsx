import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  canSelectWalletStep,
  syncWalletWorkHash,
  walletWorkFromHash,
  walletHashForWork,
} from "@/components/admin/workspace-16-wallet";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";

const h = vi.hoisted(() => ({
  list: vi.fn(),
  credit: vi.fn(),
  upload: vi.fn(),
  receipt: vi.fn(),
  resolve: vi.fn(),
  preview: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ id, fallback }: { id: string; fallback: string }) => (
    <span data-ui-text={id}>{fallback}</span>
  ),
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: 16, role: "admin", isActive: true },
    sessionScope: { accountId: 16, epoch: 1 },
    isCurrentSession: () => true,
  }),
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      admin: { transactions: { list: { invalidate: vi.fn() } } },
      cashWallet: {
        resolveOverpayment: { fetch: h.resolve },
        previewResolvedOverpayment: { fetch: h.preview },
        readOverpaymentAttachment: { fetch: vi.fn() },
        adminOperationReceipt: { fetch: h.receipt },
      },
    }),
    admin: {
      transactions: {
        list: {
          useQuery: (input: unknown) => {
            h.list(input);
            return {
              data: {
                data: [
                  {
                    id: 916,
                    userName: "合成會員",
                    memberNo: "RP-SYNTHETIC-16",
                    type: "WITHDRAWAL",
                    status: "PENDING",
                    amount: "80.00",
                    proofImage: null,
                    note: "保留原提款歷史",
                    description: null,
                    createdAt: new Date("2026-12-16T00:00:00Z"),
                  },
                ],
                total: 1,
              },
              isLoading: false,
              isError: false,
              refetch: vi.fn(),
            };
          },
        },
        approve: {
          useMutation: () => ({ mutate: h.approve, isPending: false }),
        },
        reject: { useMutation: () => ({ mutate: h.reject, isPending: false }) },
      },
    },
    cashWallet: {
      creditResolvedOverpayment: {
        useMutation: (options: unknown) => {
          expect(options).toEqual({ retry: false });
          return { mutateAsync: h.credit };
        },
      },
      uploadOverpaymentAttachment: {
        useMutation: (options: unknown) => {
          expect(options).toEqual({ retry: false });
          return { mutateAsync: h.upload };
        },
      },
    },
  },
}));
import AdminWallet from "./AdminWallet";
import {
  AdminCashOverpayment1211,
  parseOverpaymentTwd,
  formatOverpaymentCents,
  type AdminCashOverpaymentAPI,
} from "@/components/AdminCashOverpayment1211";
import {
  difference,
  validateResolvedPreview,
} from "@/components/adminCashOverpaymentJournal";
import type { ResolvedOverpaymentSource } from "@shared/cashWalletOverpayment";

const source: ResolvedOverpaymentSource = {
  sourceId: 601,
  sourceToken: "a".repeat(64),
  sourceIdentity: "bank-transfer-record:601",
  userId: 901,
  memberNo: "RP00901",
  name: "合成測試會員",
  shipmentId: 801,
  shipmentNo: "SYN-801",
  paymentId: 701,
  bankTransferId: 601,
  revision: 7,
  status: "PENDING",
  orderReceivableCents: "100000",
  alreadyReturnedCents: "1234",
  invoiceAmountCents: "100000",
  invoiceNumber: "AB12345678",
  eligible: true,
  reason: null,
};
const base = {
  busy: false,
  hasSource: false,
  hasReview: false,
  hasPending: false,
  hasResult: false,
};
const panelTag = (html: string, id: string) =>
  html.match(
    new RegExp(`<section[^>]*data-admin-work-panel="${id}"[^>]*>`)
  )?.[0] ?? "";

describe("第16單元錢包工作區（真React SSR）", () => {
  it("原總覽#history直達交易工作，切換同步hash並保留路徑查詢，不呼叫writer", () => {
    vi.clearAllMocks();
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      location: {
        hash: "#history",
        pathname: "/admin/wallet",
        search: "?source=dashboard",
      },
      history: { state: { retained: true }, replaceState },
    });
    try {
      const html = renderToStaticMarkup(<AdminWallet />);
      expect(panelTag(html, "history")).not.toMatch(/hidden|inert/);
      expect(panelTag(html, "overpayment")).toMatch(/hidden.*inert/);
      syncWalletWorkHash("overpayment");
      expect(replaceState).toHaveBeenLastCalledWith(
        { retained: true },
        "",
        "/admin/wallet?source=dashboard"
      );
      syncWalletWorkHash("history");
      expect(replaceState).toHaveBeenLastCalledWith(
        { retained: true },
        "",
        "/admin/wallet?source=dashboard#history"
      );
      expect(walletWorkFromHash("")).toBe("overpayment");
      expect(walletWorkFromHash("#unknown")).toBe("overpayment");
      expect(walletHashForWork("history")).toBe("#history");
      for (const fn of [
        h.resolve,
        h.preview,
        h.credit,
        h.upload,
        h.receipt,
        h.approve,
        h.reject,
      ])
        expect(fn).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("初始只呈現核對原付款，交易清單保持掛載且hidden/inert，沒有送出任何金融API", () => {
    vi.clearAllMocks();
    const html = renderToStaticMarkup(<AdminWallet />);
    expect(panelTag(html, "overpayment")).not.toMatch(/hidden|inert/);
    expect(panelTag(html, "history")).toMatch(/hidden/);
    expect(panelTag(html, "history")).toMatch(/inert/);
    expect(panelTag(html, "source")).not.toMatch(/hidden|inert/);
    for (const id of ["data", "preview", "result"])
      expect(panelTag(html, id)).toMatch(/hidden.*inert/);
    expect(html).toContain("RP-SYNTHETIC-16");
    expect(html).toContain("核准提款");
    expect(html).toContain("拒絕提款");
    expect(html).toContain("返回交易紀錄");
    expect(html).toContain("sticky bottom-0");
    expect(h.list).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      status: "PENDING",
      type: undefined,
      search: undefined,
    });
    for (const fn of [
      h.resolve,
      h.preview,
      h.credit,
      h.upload,
      h.receipt,
      h.approve,
      h.reject,
    ])
      expect(fn).not.toHaveBeenCalled();
  });
  it("八個欄位名稱完整保存，銀行未知與未開票不補0", () => {
    const html = renderToStaticMarkup(<AdminWallet />);
    for (const name of [
      "會員編號",
      "銀行實收金額",
      "訂單應收金額",
      "溢繳金額",
      "溢繳原因",
      "轉帳憑證",
      "發票開立金額",
      "發票號碼",
    ])
      expect(html).toContain(`aria-label="${name}"`);
    expect(html).toContain('aria-label="搜尋會員編號或姓名"');
    expect(html).toContain('data-testid="overpayment-eight-fields"');
    expect(html).not.toContain('value="NT$ 0');
    expect(html).toContain('data-ui-text="copy.eb34b6310ab4333bf626"');
    expect(html).toContain('data-ui-text="copy.af38f7c74a1bd20c56d2"');
  });
  it("兩個工作保持同一React內容，而不是切選就卸載", () => {
    const sections = [
      {
        id: "overpayment",
        label: "溢繳轉入錢包",
        content: <input defaultValue="未保存草稿" />,
      },
      { id: "history", label: "交易紀錄", content: <p>歷史紀錄</p> },
    ];
    for (const active of ["overpayment", "history"]) {
      const html = renderToStaticMarkup(
        <AdminWorkSections sections={sections} active={active} />
      );
      expect(html).toContain('value="未保存草稿"');
      expect(html).toContain("歷史紀錄");
      expect(panelTag(html, active)).not.toMatch(/hidden|inert/);
      expect(
        panelTag(html, active === "history" ? "overpayment" : "history")
      ).toMatch(/hidden.*inert/);
    }
  });
  it("非完整管理員或session會員不符只顯示權限，不出現表單", () => {
    const api = {} as AdminCashOverpaymentAPI;
    for (const actor of [
      { id: 16, role: "warehouse", isActive: true },
      { id: 16, role: "admin", isActive: false },
      { id: 17, role: "admin", isActive: true },
    ]) {
      const html = renderToStaticMarkup(
        <AdminCashOverpayment1211
          actor={actor}
          sessionScope={{ accountId: 16, epoch: 1 }}
          isCurrentSession={() => true}
          api={api}
        />
      );
      expect(html).toContain("僅限目前有效的完整管理員");
      expect(html).not.toContain('data-testid="overpayment-eight-fields"');
    }
  });
});

describe("第16單元步驟與原金額安全守衛", () => {
  it("未選會員原單不能進資料、預覽或確認，選頁不取得預覽", () => {
    expect(canSelectWalletStep("source", base)).toBe(true);
    for (const step of ["data", "preview", "result", "unknown"])
      expect(canSelectWalletStep(step, base)).toBe(false);
    expect(canSelectWalletStep("data", { ...base, hasSource: true })).toBe(
      true
    );
    expect(canSelectWalletStep("preview", { ...base, hasSource: true })).toBe(
      false
    );
    expect(
      canSelectWalletStep("preview", {
        ...base,
        hasSource: true,
        hasReview: true,
      })
    ).toBe(true);
  });
  it("進行中不能切任何單案工作", () => {
    for (const step of ["source", "data", "preview", "result"])
      expect(
        canSelectWalletStep(step, {
          ...base,
          busy: true,
          hasSource: true,
          hasReview: true,
        })
      ).toBe(false);
  });
  it("UNKNOWN或已確認來源只能留結果，不可另開表單解除來源鎖", () => {
    for (const state of [
      { ...base, hasPending: true },
      { ...base, hasResult: true },
    ]) {
      expect(canSelectWalletStep("result", state)).toBe(true);
      for (const step of ["source", "data", "preview"])
        expect(canSelectWalletStep(step, state)).toBe(false);
    }
  });
  it("金額用BigInt保留分，空值不是0，未知應收不猜溢繳", () => {
    expect(parseOverpaymentTwd("1203.45")).toBe("120345");
    expect(parseOverpaymentTwd("9999999999.99")).toBe("999999999999");
    for (const amount of ["", " ", "-1", "1.999", "1e3", "01", "10000000000"])
      expect(() => parseOverpaymentTwd(amount)).toThrow();
    expect(formatOverpaymentCents(null)).toBe("待查證（不是零）");
    expect(difference("120345", source)).toBe("19111");
    expect(
      difference("120345", { ...source, orderReceivableCents: null })
    ).toBeNull();
  });
  it("原預覽token、會員、發票、CAS revision及全部精確金額保持原校驗", () => {
    const input = {
      sourceId: 601,
      sourceToken: source.sourceToken,
      receivedCents: "120345",
      reason: "合成溢繳原因",
      attachmentToken: "attachment-" + "a".repeat(64),
      adminReconciled: true as const,
    };
    const preview = {
      source,
      receivedCents: "120345",
      orderReceivableCents: "100000",
      alreadyReturnedCents: "1234",
      amountCents: "19111",
      eligible: true,
      reason: null,
      confirmationToken: "b".repeat(64),
      readAt: "2026-12-16T00:00:00Z",
    };
    expect(() => validateResolvedPreview(preview, input, source)).not.toThrow();
    for (const change of [
      { confirmationToken: null },
      { amountCents: "19112" },
      { source: { ...source, userId: 902 } },
      { source: { ...source, revision: 8 } },
      { source: { ...source, invoiceNumber: "AB87654321" } },
    ])
      expect(() =>
        validateResolvedPreview({ ...preview, ...change }, input, source)
      ).toThrow();
  });
});
