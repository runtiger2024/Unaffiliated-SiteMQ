import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import {
  canSelectWarehouseCase,
  inspectionDraft,
  isWarehouseDraftDirty,
  summarizeWarehouseWork,
} from "@/components/admin/workspace-10-state";
import {
  blankPackedBox,
  buildPackedUnits,
  warehouseConfigFromForm,
} from "@/lib/warehouseUi";
import {
  defaultWarehouseConfig,
  type InspectionTask,
} from "@shared/warehouseOperations";

const fixture = vi.hoisted(() => ({
  detail: undefined as any,
  pending: null as any,
  notice: "",
  mutation: vi.fn(),
  receipt: vi.fn(),
  photo: vi.fn(),
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: { fallback: string }) => <>{fallback}</>,
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 7 }, sessionScope: { epoch: 1 } }),
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => <main>{children}</main>,
}));
vi.mock("@/components/brand/FeatureArtwork", () => ({
  FeatureHero: ({ title, description }: any) => (
    <header>
      <h1>{title}</h1>
      {description}
    </header>
  ),
  FeatureEmpty: ({ children }: any) => <div>{children}</div>,
  FeatureDecoration: () => <span />,
}));
vi.mock("@/components/warehouseOperations/useQueryIsolation", () => ({
  useWarehouseQueryIsolation: () => undefined,
}));
vi.mock("@/components/warehouseOperations/useOperation", () => ({
  useWarehouseOperation: () => ({
    pending: fixture.pending,
    message: fixture.notice,
    send: fixture.mutation,
    recover: fixture.receipt,
  }),
}));
vi.mock("@/components/warehouseOperations/trpc", () => ({
  warehouseTrpc: {
    useUtils: () => ({
      warehouseOperations: {
        adminSearch: { fetch: vi.fn() },
        adminGetPhotoUploadReceipt: { fetch: fixture.receipt },
      },
      client: {
        warehouseOperations: {
          adminGetPhoto: { query: fixture.photo },
          getMyPhoto: { query: fixture.photo },
        },
      },
    }),
    warehouseOperations: {
      adminGetDetail: {
        useQuery: () => ({
          data: fixture.detail,
          isLoading: false,
          isFetching: false,
          refetch: vi.fn(),
        }),
      },
      getConfig: { useQuery: () => ({ data: undefined }) },
      adminPublishQuote: {
        useMutation: () => ({ mutateAsync: fixture.mutation }),
      },
      adminSaveConfig: {
        useMutation: () => ({ mutateAsync: fixture.mutation }),
      },
      adminUploadPhoto: {
        useMutation: () => ({
          isPending: false,
          mutateAsync: fixture.mutation,
        }),
      },
      adminUpdateTask: {
        useMutation: () => ({ mutateAsync: fixture.mutation }),
      },
    },
  },
}));
vi.mock("@/components/warehouseOperations/completionTrpc", () => ({
  warehouseCompletionTrpc: {
    useUtils: () => ({
      warehouseCompletion: {
        invalidate: vi.fn(),
        pickingDetail: { reset: vi.fn() },
      },
    }),
    warehouseCompletion: {
      warehouses: { useQuery: () => ({}) },
      pickingDetail: { useQuery: () => ({}) },
      pickingWrite: {
        useMutation: () => ({
          isPending: false,
          mutateAsync: fixture.mutation,
        }),
      },
    },
  },
}));
vi.mock("@/lib/soleWarehouseContext", () => ({
  useSoleWarehouseContext: () => ({
    warehouseId: 3,
    ticket: {},
    ready: true,
    sole: { name: "驗收倉" },
    options: [],
    selectWarehouse: vi.fn(),
  }),
}));
import {
  Operations,
  ConfigEditor,
  TaskEditor,
} from "./AdminWarehouseOperations";
import { PrivateWarehousePhoto } from "@/components/warehouseOperations/PrivateWarehousePhoto";
import { SeaQuoteCard } from "@/components/warehouseOperations/Presentation";

const task: InspectionTask = {
  shipmentId: 11,
  packageId: 21,
  revision: 4,
  status: "IN_PROGRESS",
  beforePhotoRefs: ["warehouse-photo:before_123456789012"],
  itemPhotoRefs: ["warehouse-photo:items_1234567890123"],
  afterPhotoRefs: ["warehouse-photo:after_1234567890123"],
  findings: "原已儲存發現",
  exceptionReason: null,
  resolutionReason: null,
  resealedAt: null,
  actorId: 7,
  updatedAt: "2026-12-16T00:00:00.000Z",
};
const remote = {
  areaName: null,
  resolutionStatus: "PENDING" as const,
  level: null,
  matchedRuleId: null,
  configRevision: null,
  estimatedCbm: null,
  ratePerCbm: null,
  estimatedMoneyCents: null,
  customerQuoteMoneyCents: null,
  differenceMoneyCents: null,
};
const readPage = () =>
  readFileSync(
    new URL("./AdminWarehouseOperations.tsx", import.meta.url),
    "utf8",
  );

beforeEach(() => {
  fixture.detail = undefined;
  fixture.pending = null;
  fixture.notice = "";
  const store = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("第10單元真React工作區與純函式focused驗收", () => {
  it("先查原單；揀貨與設定在獨立hidden/inert工作，初次呈現不送出", () => {
    const html = renderToStaticMarkup(<Operations accountId={7} />);
    expect(html).toContain("完整LH單號或RP會員編號");
    expect(html).toContain("找案與驗貨／報價");
    expect(html).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="picking"/,
    );
    expect(html).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="settings"/,
    );
    expect(html).not.toContain("data-admin-record");
    expect(fixture.mutation).not.toHaveBeenCalled();
    expect(fixture.photo).not.toHaveBeenCalled();
  });
  it("工作切換內容包含相機輸入與草稿；只有選中工作可操作", () => {
    const sections = [
      { id: "review", label: "核對", content: <p>原單資料</p> },
      {
        id: "photos",
        label: "照片",
        content: (
          <>
            <input type="file" capture="environment" />
            <textarea defaultValue="未儲存草稿" />
          </>
        ),
      },
    ];
    const review = renderToStaticMarkup(
      <AdminWorkSections sections={sections} active="review" />,
    );
    const photos = renderToStaticMarkup(
      <AdminWorkSections sections={sections} active="photos" />,
    );
    expect(review).toContain('data-admin-work-panel="photos"');
    expect(review).toContain("未儲存草稿");
    expect(review).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="photos"/,
    );
    expect(photos).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="review"/,
    );
    expect(photos).toContain('capture="environment"');
    expect(photos).toContain("未儲存草稿");
  });
  it("驗貨保存沿原三類照片、相機與全部六項具名操作", () => {
    const html = renderToStaticMarkup(
      <TaskEditor task={task} accountId={7} refresh={vi.fn()} />,
    );
    for (const value of [
      "開箱前照片",
      "內容物照片",
      "重封後照片",
      "使用相機拍照",
      "開始開箱",
      "保存照片與紀錄",
      "登記異常並暫停",
      "客服覆核重封",
      "完成開箱",
      "取消未開始作業",
      "原已儲存發現",
    ])
      expect(html).toContain(value);
    expect(fixture.mutation).not.toHaveBeenCalled();
    expect(fixture.photo).not.toHaveBeenCalled();
  });
  it("已完成案仍可切換閱讀三類照片，不會因終止作業而鎖住照片階段", () => {
    const html = renderToStaticMarkup(
      <TaskEditor
        task={{ ...task, status: "COMPLETED" }}
        accountId={7}
        refresh={vi.fn()}
      />,
    );
    expect(html).toMatch(/<select[^>]*aria-label="包裹21照片階段"[^>]*>/);
    expect(
      html.match(/<select[^>]*aria-label="包裹21照片階段"[^>]*>/)?.[0],
    ).not.toContain("disabled");
    expect(html).toContain("開箱前照片");
    expect(html).toContain("內容物照片");
    expect(html).toContain("重封後照片");
    expect(fixture.mutation).not.toHaveBeenCalled();
  });
  it("UNKNOWN照片僅顯示原收據查詢並鎖完成，不再次上傳", () => {
    sessionStorage.setItem(
      "piggy-photo-pending:7:11:21",
      JSON.stringify({
        operationKey: "photo_original_1234567890",
        stage: "items",
      }),
    );
    const html = renderToStaticMarkup(
      <TaskEditor task={task} accountId={7} refresh={vi.fn()} />,
    );
    expect(html).toContain("查原照片保存結果（不重新上傳）");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>完成開箱<\/button>/);
    expect(fixture.mutation).not.toHaveBeenCalled();
  });
  it("UNKNOWN原作業僅顯示查詢，保存與完成維持鎖定", () => {
    fixture.pending = {
      operationKey: "warehouse_original_123456",
      kind: "TASK",
    };
    const html = renderToStaticMarkup(
      <TaskEditor task={task} accountId={7} refresh={vi.fn()} />,
    );
    expect(html).toContain("查詢上次作業結果（不重送）");
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*>保存照片與紀錄<\/button>/,
    );
    expect(fixture.mutation).not.toHaveBeenCalled();
    expect(fixture.receipt).not.toHaveBeenCalled();
  });
  it("設定獨立保存範圍、原價格及期限，啟停用Switch不自動保存", () => {
    const save = vi.fn();
    const html = renderToStaticMarkup(
      <ConfigEditor
        config={defaultWarehouseConfig()}
        pending={false}
        onSave={save}
      />,
    );
    expect(html).toContain("本次保存範圍");
    expect(html).toContain('role="switch"');
    expect(html).toContain("儲存後生效");
    expect(html).toContain("報價有效時間");
    expect(save).not.toHaveBeenCalled();
    const config = warehouseConfigFromForm(defaultWarehouseConfig(), {
      price: "50.25",
      validMinutes: "60",
      termsVersion: "v2",
      terms: "開箱服務說明",
      inspectionEnabled: true,
      quoteEnabled: true,
    });
    expect(config.inspectionUnitMoneyCents).toBe(5025);
    expect(config.quoteTtlMs).toBe(3600000);
    expect(config.revision).toBe(1);
  });
  it("私有照片初次呈現不讀取、不公開，保留個別照片名稱", () => {
    const html = renderToStaticMarkup(
      <PrivateWarehousePhoto
        shipmentId={11}
        photoRef={task.beforePhotoRefs[0]}
        staff
        label="開箱前照片 1"
      />,
    );
    expect(html).toContain("授權讀取開箱前照片 1");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("warehouse-photo:");
    expect(fixture.photo).not.toHaveBeenCalled();
  });
  it("費用與來源仍為已保存報價，未知金額不改零", () => {
    const html = renderToStaticMarkup(
      <SeaQuoteCard
        quote={{
          shipmentId: 11,
          quoteRevision: 2,
          shipmentRevision: 5,
          digest: "a".repeat(64),
          state: "AWAITING_ACCEPTANCE",
          createdAt: "2026-12-16T00:00:00.000Z",
          expiresAt: "2026-12-17T00:00:00.000Z",
          acceptedAt: null,
          packedUnits: [
            {
              id: "最後外箱1",
              packingUnit: "final_packed_unit",
              measurementStatus: "measured",
              length: 12,
              width: 13,
              height: 14,
              weight: 2.5,
              sources: [{ packageId: 21, sourceBoxNumber: 2 }],
            },
          ],
          totalMoneyCents: 42500,
          feeRows: [{ label: "原費率運費", moneyCents: 42500 }],
          reason: "最後外箱人工實測",
          remote,
          inspection: null,
        }}
      />,
    );
    expect(html).toContain("21/2");
    expect(html).toContain("12×13×14");
    expect(html).toContain("原費率運費");
    expect(html).toContain("425");
  });
  it("只讀離開不確認；dirty切案需確認；UNKNOWN不能切案解除鎖", () => {
    const confirm = vi.fn(() => true);
    expect(
      canSelectWarehouseCase(11, 12, { dirty: false, blocked: false }, confirm),
    ).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(
      canSelectWarehouseCase(11, 12, { dirty: true, blocked: false }, confirm),
    ).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
    expect(
      canSelectWarehouseCase(11, 12, { dirty: false, blocked: true }, confirm),
    ).toBe(false);
    expect(
      summarizeWarehouseWork([
        { dirty: true, blocked: false },
        { dirty: false, blocked: true },
      ]),
    ).toMatchObject({ dirty: true, blocked: true });
  });
  it("照片／發現／重封草稿確實比對，不因服務資料同值刷新產生dirty", () => {
    const draft = inspectionDraft(task);
    expect(isWarehouseDraftDirty(draft, structuredClone(draft))).toBe(false);
    expect(isWarehouseDraftDirty(draft, { ...draft, findings: "新輸入" })).toBe(
      true,
    );
    expect(
      isWarehouseDraftDirty(draft, {
        ...draft,
        photos: {
          ...draft.photos,
          after: [...draft.photos.after, "warehouse-photo:new_123456789012345"],
        },
      }),
    ).toBe(true);
  });
  it("最後外箱沿原payload，不接受到貨空白尺寸或重複原箱分配", () => {
    expect(() => buildPackedUnits([blankPackedBox(1)])).toThrow();
    const box = {
      ...blankPackedBox(1),
      length: "12",
      width: "13",
      height: "14",
      weight: "2.5",
      contents: [{ packageId: "21", boxNumber: "2" }],
    };
    expect(buildPackedUnits([box])[0]).toMatchObject({
      packingUnit: "final_packed_unit",
      measurementStatus: "measured",
      sources: [{ packageId: 21, sourceBoxNumber: 2 }],
    });
    expect(() => buildPackedUnits([box, { ...box, id: "外箱2" }])).toThrow(
      "同一原箱只能安排",
    );
  });
  it("本單元編譯語法及原handler契約：不以版本key卸載草稿、四工作不送出", () => {
    const source = readPage();
    expect(source).not.toContain(
      "key={`${t.shipmentId}:${t.packageId}:${t.revision}`}",
    );
    expect(source).not.toContain("<Dialog");
    expect(source).toContain('id: "review"');
    expect(source).toContain('id: "photos"');
    expect(source).toContain('id: "packing"');
    expect(source).toContain('id: "result"');
    const ast = ts.createSourceFile("AdminWarehouseOperations.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const quoteCalls: ts.CallExpression[] = [];
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "send" && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === "QUOTE") quoteCalls.push(node);
      ts.forEachChild(node, visit);
    }
    visit(ast);
    expect(quoteCalls).toHaveLength(1);
    expect(source.replace(/\s+/g, "")).toContain("expectedQuoteRevision:quoteBasis.quoteRevision");
    expect(source.replace(/\s+/g, "")).toContain("expectedTaskRevision:taskRevision");
    expect(source).toContain("auth.sessionScope.epoch");
    for (const file of [
      "./AdminWarehouseOperations.tsx",
      "../../components/warehouseOperations/PickingPanel.tsx",
      "../../components/warehouseOperations/PrivateWarehousePhoto.tsx",
      "../../components/warehouseOperations/Presentation.tsx",
    ]) {
      const path = new URL(file, import.meta.url);
      const result = ts.transpileModule(readFileSync(path, "utf8"), {
        fileName: path.pathname,
        reportDiagnostics: true,
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      });
      expect(result.diagnostics ?? []).toEqual([]);
    }
  });
});
