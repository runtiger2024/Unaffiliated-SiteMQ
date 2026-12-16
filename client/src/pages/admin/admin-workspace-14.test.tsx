import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
import {
  coinWorkFromHash,
  coinWorkPath,
  adjustmentReasonNote,
} from "@/components/admin/workspace-14-state";
import {
  coinReviewPayload,
  coinReviewDue,
  coinReviewPath,
  type CoinReviewTask,
} from "@/lib/coinAdminReview";
import {
  adjustmentDraft,
  validAdjustmentReceipt,
  definiteAdjustmentRollback,
  type PendingAdjustment,
} from "@/lib/coinAdminAdjustment";

const fake = vi.hoisted(() => {
  const mutation = vi.fn();
  const read = {
    data: undefined,
    error: null,
    isLoading: false,
    isFetching: false,
    isPending: false,
    refetch: vi.fn(async () => ({ data: undefined })),
  };
  const api: any = new Proxy(
    {},
    {
      get: (_, property) =>
        property === "useUtils"
          ? () => ({ piggyCoins: {} })
          : new Proxy(
              {},
              {
                get: () => ({
                  useQuery: () => read,
                  useMutation: () => ({
                    isPending: false,
                    mutateAsync: mutation,
                  }),
                }),
              }
            ),
    }
  );
  return { mutation, api, navigate: vi.fn() };
});
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: { fallback: string }) => fallback,
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: 1, role: "admin", isActive: true },
    sessionScope: { accountId: 1, epoch: 0 },
    loading: false,
    error: null,
    isCurrentSession: () => true,
  }),
}));
vi.mock("@/lib/v402WH/useWHRead", () => ({
  useWHSession: () => ({ accountId: 1, epoch: 0 }),
}));
vi.mock("@/lib/v402W0/session", () => ({
  getWebSession: () => ({ accountId: 1, epoch: 0 }),
  isCurrentWebSession: () => true,
}));
vi.mock("@/lib/trpc", () => ({ trpc: fake.api }));
vi.mock("wouter", () => ({
  useLocation: () => ["/admin/piggy-coins", fake.navigate],
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ cancelQueries: vi.fn(), removeQueries: vi.fn() }),
}));
import AdminPiggyCoins from "./AdminPiggyCoins";
import { CoinReviewWorkspace } from "@/components/admin/workspace-14-review";
import { CoinProgramAdmin } from "@/components/CoinProgramAdmin";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";

const first: CoinReviewTask = {
  id: "00000000-0000-4000-8000-000000000001",
  activityId: "threads_post",
  status: "PENDING",
  userId: 12,
  memberNo: "RP0012",
  memberName: "王會員",
  url: "https://example.org/post",
  evidence: "第一案作品證據",
  verificationEvidence: "第一案上次紀錄",
  periodsPaid: 0,
  periods: 3,
  nextDueAt: null,
  lastPaidAt: null,
};
const second: CoinReviewTask = {
  ...first,
  id: "00000000-0000-4000-8000-000000000002",
  userId: 13,
  evidence: "第二案作品證據",
};
const reviewProps = {
  rows: [first, second],
  selected: null,
  evidence: "",
  onSelect: vi.fn(),
  onEvidence: vi.fn(),
  onReview: vi.fn(),
  onReload: vi.fn(),
  disabled: false,
  unavailable: false,
  busy: false,
};
const buttonHtml = (html: string, name: string) =>
  (html.match(/<button\b[\s\S]*?<\/button>/g) ?? []).find(button =>
    button.includes(name)
  ) ?? "";

describe("第14單元五種工作與直達", () => {
  it("原兩個審核deep links及大使別名維持同一路由", () => {
    expect(coinReviewPath("activities")).toBe(
      "/admin/piggy-coins#coin-application-review"
    );
    expect(coinReviewPath("ambassador")).toBe(
      "/admin/piggy-coins#ambassador-review"
    );
    expect(coinWorkFromHash("#ambassador")).toBe("ambassador");
    for (const work of [
      "activities",
      "ambassador",
      "manual",
      "records",
      "settings",
    ] as const)
      expect(
        coinWorkFromHash(coinWorkPath(work).split("/admin/piggy-coins")[1])
      ).toBe(work);
  });
  it("真React渲染五工作，只有活動工作選中，選頁不送mutation或導向", () => {
    const html = renderToStaticMarkup(<AdminPiggyCoins />);
    for (const name of ["活動審核", "大使申請", "手動調幣", "紀錄查詢", "設定"])
      expect(html).toContain(name);
    expect(html).toMatch(/data-admin-work-panel="activities"/);
    for (const work of ["ambassador", "manual", "records", "settings"])
      expect(html).toMatch(
        new RegExp(
          `<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="${work}"`
        )
      );
    expect(fake.mutation).not.toHaveBeenCalled();
    expect(fake.navigate).not.toHaveBeenCalled();
  });
  it("共用工作內容仍掛載，不選中的輸入hidden及inert", () => {
    const html = renderToStaticMarkup(
      <AdminWorkSections
        active="records"
        sections={[
          {
            id: "manual",
            label: "調整",
            content: <textarea defaultValue="未保存原草稿" />,
          },
          { id: "records", label: "紀錄", content: "唯讀內容" },
        ]}
      />
    );
    expect(html).toContain("未保存原草稿");
    expect(html).toMatch(
      /<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="manual"/
    );
  });
});
describe("先查資料再選單案", () => {
  it("清單只有具名查看，未選案沒有核實表單或發幣動作", () => {
    const html = renderToStaticMarkup(<CoinReviewWorkspace {...reviewProps} />);
    expect(html).toContain("RP0012");
    expect(html).toContain("查看並核對申請");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("核實通過／發首期");
    expect(reviewProps.onReview).not.toHaveBeenCalled();
  });
  it("選案整頁只載入本案作品、專屬草稿，歷史不預設顯示", () => {
    const html = renderToStaticMarkup(
      <CoinReviewWorkspace
        {...reviewProps}
        selected={first}
        evidence="第一案人工核對草稿"
      />
    );
    expect(html).toContain("data-admin-record");
    expect(html).toContain(`coin-evidence-${first.id}`);
    expect(html).toContain("第一案作品證據");
    expect(html).toContain("第一案人工核對草稿");
    expect(html).not.toContain("第二案作品證據");
    expect(html).toMatch(
      /<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="history"/
    );
    expect(buttonHtml(html, "核實通過／發首期")).not.toContain('disabled=""');
  });
  it("資料讀取未確認或證據不合格仍鎖原動作", () => {
    for (const props of [
      { unavailable: true, evidence: "人工核對有效" },
      { unavailable: false, evidence: "" },
    ]) {
      const html = renderToStaticMarkup(
        <CoinReviewWorkspace {...reviewProps} selected={first} {...props} />
      );
      expect(buttonHtml(html, "核實通過／發首期")).toContain('disabled=""');
    }
  });
  it("兌換與活動清單分開，未選資料不開長編輯表單", () => {
    const html = renderToStaticMarkup(
      <CoinProgramAdmin
        revision={7}
        activities={[
          {
            id: "threads_post",
            title: "Threads",
            coins: 1000,
            periods: 3,
            enabled: true,
            platform: "threads",
            verifiedEvent: "人工核實",
          },
        ]}
        items={[]}
        disabled={false}
        onActivity={vi.fn(async () => true)}
        onCatalog={vi.fn(async () => true)}
      />
    );
    expect(html).toContain("編輯活動：Threads");
    expect(html).not.toContain('id="coin-activity-title"');
    expect(html).toMatch(
      /<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="catalog"/
    );
  });
});
describe("原調幣與審核安全契約", () => {
  it("原因與備註保留原唯一note欄位，幣数仍先預覽", () => {
    const note = adjustmentReasonNote(" 人工更正 ", " 經會員核對 ");
    expect(adjustmentDraft("20", "minus", note, 100)).toEqual({
      deltaCoins: -20,
      expectedBalanceCoins: 100,
      balanceCoins: 80,
      note: "原因：人工更正\n備註：經會員核對",
    });
    expect(() => adjustmentReasonNote("", "備註")).toThrow();
    expect(() => adjustmentReasonNote("原因", "")).toThrow();
    expect(() => adjustmentDraft("0", "plus", note, 100)).toThrow();
    expect(() => adjustmentDraft("101", "minus", note, 100)).toThrow();
  });
  it("審核payload仍重核選中資料與分組，不跨案、不跨大使", () => {
    expect(
      coinReviewPayload(
        first,
        { ...first },
        "activities",
        "APPROVE",
        " 人工已核對作品 "
      )
    ).toEqual({
      submissionId: first.id,
      decision: "APPROVE",
      evidence: "人工已核對作品",
    });
    expect(() =>
      coinReviewPayload(first, second, "activities", "APPROVE", "已查核")
    ).toThrow();
    expect(() =>
      coinReviewPayload(first, first, "ambassador", "APPROVE", "已查核")
    ).toThrow();
    expect(() =>
      coinReviewPayload(
        first,
        { ...first, periods: 6 },
        "activities",
        "APPROVE",
        "已查核"
      )
    ).toThrow();
  });
  it("每月重新核實與首發期數守衛保持", () => {
    const now = Date.parse("2026-12-16T10:00:00Z");
    const due = {
      ...first,
      status: "ACTIVE",
      periodsPaid: 1,
      nextDueAt: "2026-12-01T00:00:00Z",
      lastPaidAt: "2026-11-01T00:00:00Z",
    };
    expect(coinReviewDue(due, now)).toBe(true);
    expect(
      coinReviewDue({ ...due, lastPaidAt: "2026-12-02T00:00:00Z" }, now)
    ).toBe(false);
    expect(coinReviewDue({ ...due, periodsPaid: 3 }, now)).toBe(false);
  });
  it("UNKNOWN與不吻合收據不解除原操作，不猜餘額", () => {
    const pending: PendingAdjustment = {
      version: 1,
      actor: { id: 1, memberNo: "RP0001", name: "管理員" },
      user: { id: 12, memberNo: "RP0012", name: "王會員" },
      unit: "COIN_V1",
      payload: {
        requestId: "admin-adjust:original",
        userId: 12,
        deltaCoins: 20,
        expectedBalanceCoins: 100,
        note: "原備註",
      },
    };
    expect(validAdjustmentReceipt({ state: "UNKNOWN" }, pending)).toBe(false);
    expect(
      definiteAdjustmentRollback({
        data: { code: "CONFLICT" },
        message: "UNKNOWN",
      })
    ).toBe(false);
    const receipt = {
      state: "CONFIRMED",
      receiptId: first.id,
      ledgerId: second.id,
      unit: "COIN_V1",
      userId: 12,
      deltaCoins: 20,
      note: "原備註",
      operatorId: 1,
      operatorMemberNo: "RP0001",
      operatorName: "管理員",
      balanceBeforeCoins: 100,
      balanceCoins: 120,
    };
    expect(validAdjustmentReceipt(receipt, pending)).toBe(true);
    expect(
      validAdjustmentReceipt({ ...receipt, balanceCoins: 0 }, pending)
    ).toBe(false);
  });
  it("僅對本單元檔案做TSX語法檢查，無整體TS/build", () => {
    for (const relative of [
      "pages/admin/AdminPiggyCoins.tsx",
      "components/CoinManualAdjustmentAdmin.tsx",
      "components/CoinOperationsAdmin.tsx",
      "components/CoinProgramAdmin.tsx",
      "components/admin/workspace-14-review.tsx",
      "components/admin/workspace-14-state.ts",
    ]) {
      const filename = path.resolve("client/src", relative);
      const source = ts.createSourceFile(
        filename,
        fs.readFileSync(filename, "utf8"),
        ts.ScriptTarget.Latest,
        true
      );
      expect((source as any).parseDiagnostics).toEqual([]);
    }
  });
});
