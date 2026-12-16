import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  intakeDraftChanged,
  WarehouseIntakeRecord,
} from "@/components/admin/workspace-8-intake";
import {
  createPhotoScanController,
  shelfLocationPayload,
} from "@/components/warehousePhotoScan/controller";
import {
  confirmsIntake,
  IntakeFeedback,
} from "@/components/warehousePhotoScan/IntakeFeedback";

vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { role: "admin", permissions: [] } }),
}));
vi.mock("./v402WA/core", () => ({ useWACurrent: () => () => true }));
vi.mock("./v402WA/PageScope", () => ({
  WAPageScope: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/WarehouseExceptionPanel", () => ({
  WarehouseExceptionPanel: () => <div>異常原工作區</div>,
}));
vi.mock("@/components/warehouseOverview/WarehouseOverview", () => ({
  WarehouseOverview: () => <div>原倉庫統計</div>,
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: { fallback: string }) => <>{fallback}</>,
}));
const calls = vi.hoisted(() => ({
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      warehouse: {
        scanLookup: { fetch: calls.fetch },
        intakeSnapshot: { cancel: vi.fn(), fetch: calls.fetch },
        todayHistory: { invalidate: vi.fn() },
      },
    }),
    warehouse: {
      scanIn: {
        useMutation: () => ({
          isPending: false,
          mutate: calls.mutate,
          mutateAsync: calls.mutateAsync,
        }),
      },
      createAndScanIn: {
        useMutation: () => ({ isPending: false, mutate: calls.mutate }),
      },
      uploadPhoto: { useMutation: () => ({ mutate: calls.mutate }) },
      searchUsers: { useQuery: () => ({ data: [], isLoading: false }) },
      selectableWarehouses: {
        useQuery: () => ({
          data: [{ id: 3, name: "合成倉", isActive: true }],
          isLoading: false,
          isFetching: false,
          refetch: vi.fn(),
        }),
      },
      scanLookup: { useQuery: () => ({ data: null, isLoading: false }) },
      todayHistory: {
        useQuery: () => ({
          data: { total: 0, data: [] },
          isLoading: false,
          isFetching: false,
        }),
      },
    },
  },
}));
import {
  ConfirmIntakeRecord,
  UnregisteredIntakeRecord,
  WarehouseScanContent,
} from "./WarehouseScan";

const pkg = {
  id: 8,
  trackingNumber: "SYN123456789",
  productName: "合成包裹",
  quantity: 1,
  status: "IN_TRANSIT",
  statusLabel: "已預報",
  userName: "合成會員",
  userMemberNo: "SYN0008",
  userId: 8,
  warehouseId: 3,
  warehouseRemark: "",
  shelfLocation: null,
  shipmentId: null,
};
const snapshot = {
  id: 8,
  warehouseId: 3,
  status: "RECEIVED",
  shelfLocation: "A-03",
  updatedAt: "2026-12-16T10:00:00Z",
  shipmentId: null,
  sourceConfirmed: true,
};
const ack = {
  success: true,
  packageId: 8,
  warehouseId: 3,
  shelfLocation: "A-03",
  committedAt: "2026-12-16T10:00:00Z",
  message: "已保存",
};

function photoController(
  extra: { snapshot?: typeof snapshot | null; ack?: typeof ack } = {}
) {
  const receive = vi.fn().mockResolvedValue(extra.ack ?? ack),
    completed = vi.fn(),
    lookup = vi.fn().mockResolvedValue({ found: true, pkg, message: "待核對" });
  const controller = createPhotoScanController({
    current: () => true,
    warehouses: () => ({
      ready: true,
      warehouseIds: [3],
      selectedWarehouseId: null,
    }),
    lookup,
    receive,
    snapshot: vi
      .fn()
      .mockResolvedValue(
        extra.snapshot === undefined ? snapshot : extra.snapshot
      ),
    changed: vi.fn(),
    completed,
  });
  return { controller, receive, completed, lookup };
}

describe("第8單元：整頁核對與不卸載內容", () => {
  it("真React呈現三段，初始只有核對內容可見且其他段掛載並inert；不自動保存", () => {
    const save = vi.fn();
    const html = renderToStaticMarkup(
      <WarehouseIntakeRecord
        title="本件"
        summary="SYN0008"
        onBack={vi.fn()}
        verify={<input defaultValue="會員核對草稿" />}
        details={<input defaultValue="A-03草稿" />}
        confirmation={<p>人工確認</p>}
        action={<button onClick={save}>確認入庫</button>}
      />
    );
    expect(html).toContain("data-admin-record");
    expect(html).toContain("會員核對草稿");
    expect(html).toContain("A-03草稿");
    expect(html).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="details"/
    );
    expect(html).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="confirm"/
    );
    expect(html).toContain("下一步：照片、分箱與貨架");
    expect(save).not.toHaveBeenCalled();
  });
  it("已預報與未預報均是真整頁、原表單仍保留，不使用Dialog", () => {
    calls.mutate.mockClear();
    const html = renderToStaticMarkup(
      <ConfirmIntakeRecord
        open
        pkg={pkg}
        message="待核對"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        isLoading={false}
        warehouseControls={<p>原作業倉</p>}
        warehouseBlock={null}
      />
    );
    expect(html).toContain("data-admin-record");
    expect(html).toContain("SYN0008");
    expect(html).toContain("更正所屬會員（管理員選填）");
    expect(html).toContain("每箱尺寸與重量");
    expect(html).toContain("到貨照片");
    expect(html).not.toContain('role="dialog"');
    const unregistered = renderToStaticMarkup(
      <UnregisteredIntakeRecord
        open
        trackingNumber="SYN123456789"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        isLoading={false}
        warehouseControls={<p>原作業倉</p>}
        warehouseBlock={null}
      />
    );
    expect(unregistered).toContain("data-admin-record");
    expect(unregistered).toContain("待認領");
    expect(unregistered).not.toContain('role="dialog"');
    expect(calls.mutate).not.toHaveBeenCalled();
  });
  it("頁面原順序相機→設備照片→今日紀錄，異常及統計另外掛載且隱藏", () => {
    const html = renderToStaticMarkup(<WarehouseScanContent />);
    expect(html.indexOf("warehouse-camera-scan")).toBeLessThan(
      html.indexOf("warehouse-photo-scan")
    );
    expect(html.indexOf("warehouse-photo-scan")).toBeLessThan(
      html.indexOf("warehouse-today-history")
    );
    expect(html).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="exceptions"/
    );
    expect(html).toMatch(
      /hidden="" inert=""[^>]*data-admin-work-panel="overview"/
    );
    expect(html).toContain("人工單號查詢（不入庫）");
    expect(html).toContain("提示音已啟用");
    expect(calls.mutate).not.toHaveBeenCalled();
    expect(calls.fetch).not.toHaveBeenCalled();
  });
});

describe("第8單元：草稿與原入庫安全", () => {
  it("純閱讀及原有欄位不dirty，真正輸入與照片、分箱才dirty", () => {
    expect(
      intakeDraftChanged(
        { remark: "原備註", shelf: "A-03" },
        { remark: "原備註", shelf: "A-03" }
      )
    ).toBe(false);
    expect(intakeDraftChanged({})).toBe(false);
    for (const draft of [
      { shelf: "A-04" },
      { photo: "preview" },
      { member: { id: 8 } },
      { quantity: 2 },
      { boxesChanged: true },
      { memberSearch: "SYN" },
    ])
      expect(intakeDraftChanged(draft)).toBe(true);
  });
  it("貨架留白仍省略payload，控制字元與超長不放行", () => {
    expect(shelfLocationPayload("  ")).toEqual({});
    expect(shelfLocationPayload(" A-03 ")).toEqual({ shelfLocation: "A-03" });
    expect(() => shelfLocationPayload("A\n03")).toThrow();
    expect(() => shelfLocationPayload("A".repeat(81))).toThrow();
  });
  it("查得包裹不自動入庫，須核對勾選；sole warehouse與貨架原payload保留", async () => {
    const { controller: scan, receive, completed } = photoController();
    await scan.manualLookup(pkg.trackingNumber);
    expect(scan.state.stage).toBe("review");
    await scan.confirm();
    expect(receive).not.toHaveBeenCalled();
    scan.setShelfLocation("A-03");
    scan.acknowledge(true);
    await scan.confirm();
    expect(receive).toHaveBeenCalledOnce();
    expect(receive).toHaveBeenCalledWith({
      packageId: 8,
      warehouseId: 3,
      shelfLocation: "A-03",
    });
    expect(scan.state.stage).toBe("done");
    expect(completed).toHaveBeenCalledOnce();
  });
  it("ACK不是成功證據；未知結果重新查原件仍不重送", async () => {
    expect(confirmsIntake(ack, null, { packageId: 8, warehouseId: 3 })).toBe(
      false
    );
    expect(
      confirmsIntake(
        ack,
        { ...snapshot, warehouseId: 4 },
        { packageId: 8, warehouseId: 3 }
      )
    ).toBe(false);
    const {
      controller: scan,
      receive,
      completed,
    } = photoController({ snapshot: null });
    await scan.manualLookup(pkg.trackingNumber);
    scan.setShelfLocation("A-03");
    scan.acknowledge(true);
    await scan.confirm();
    expect(scan.state.stage).toBe("unknown");
    expect(completed).not.toHaveBeenCalled();
    scan.reset();
    await scan.manualLookup(pkg.trackingNumber);
    scan.acknowledge(true);
    await scan.confirm();
    expect(receive).toHaveBeenCalledOnce();
    expect(scan.block).toBeTruthy();
    const html = renderToStaticMarkup(
      <IntakeFeedback
        state={{ phase: "unknown", message: "結果待確認，不可重送" }}
      />
    );
    expect(html).toContain('data-intake-phase="unknown"');
    expect(html).not.toContain("warehouse-intake-success-icon");
  });
});

describe("第8單元：保存中及倉scope隔離", () => {
  it("保存中固定下一步與返回均停用，阻擋原因留在本件附近", () => {
    const html = renderToStaticMarkup(
      <WarehouseIntakeRecord
        title="本件"
        summary="SYN0008"
        blocked
        onBack={vi.fn()}
        verify={<p>原會員</p>}
        details={<p>原貨架</p>}
        confirmation={<p>核對</p>}
        action={<button>確認入庫</button>}
        feedback={
          <IntakeFeedback
            state={{ phase: "checking", message: "正在核對新紀錄" }}
          />
        }
      />
    );
    expect(html).toContain('disabled=""');
    expect(html).toContain("操作尚未完成或結果待確認");
    expect(html).toContain('data-intake-phase="checking"');
    expect(html).toContain("正在核對新紀錄");
  });
  it("保存中更換原作業倉，舊回覆不顯示成功且不得重送", async () => {
    let resolve!: (value: typeof ack) => void;
    let scope = { ready: true, warehouseIds: [3], selectedWarehouseId: 3 };
    const receive = vi.fn(
      () =>
        new Promise<typeof ack>(done => {
          resolve = done;
        })
    );
    const completed = vi.fn();
    const scan = createPhotoScanController({
      current: () => true,
      warehouses: () => scope,
      lookup: vi
        .fn()
        .mockResolvedValue({ found: true, pkg, message: "待核對" }),
      receive,
      snapshot: vi.fn().mockResolvedValue(snapshot),
      changed: vi.fn(),
      completed,
    });
    await scan.manualLookup(pkg.trackingNumber);
    scan.setShelfLocation("A-03");
    scan.acknowledge(true);
    const pending = scan.confirm();
    expect(scan.state.stage).toBe("submitting");
    scope = { ready: true, warehouseIds: [4], selectedWarehouseId: 4 };
    scan.warehouseChanged();
    resolve(ack);
    await pending;
    expect(scan.state.stage).toBe("unknown");
    expect(completed).not.toHaveBeenCalled();
    await scan.confirm();
    expect(receive).toHaveBeenCalledOnce();
  });
  it("多倉未選倉不查包裹也不入庫，不推定預設倉", async () => {
    const lookup = vi.fn(),
      receive = vi.fn();
    const scan = createPhotoScanController({
      current: () => true,
      warehouses: () => ({
        ready: true,
        warehouseIds: [3, 4],
        selectedWarehouseId: null,
      }),
      lookup,
      receive,
      changed: vi.fn(),
      completed: vi.fn(),
    });
    await scan.manualLookup(pkg.trackingNumber);
    expect(lookup).not.toHaveBeenCalled();
    expect(receive).not.toHaveBeenCalled();
    expect(scan.state.message).toContain("作業倉");
  });
});
