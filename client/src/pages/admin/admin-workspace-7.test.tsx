import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WarehouseDTO } from "@shared/warehouse";
import { warehouseDraft } from "./v394/helpers";
import { filterWarehouseRecords, initialWarehouseWork, legacyAssignmentHasDraft, warehouseDraftChanged, warehouseWorkEntries } from "@/components/admin/workspace-7-warehouses";
import { legacyAssignmentPayload } from "@/components/WarehouseOperationPicker";
import { AdminWorkSections, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { AdminWarehousesContent } from "./AdminWarehouses";
import { LegacyWarehouseAssignment } from "@/components/LegacyWarehouseAssignment";

const fixture: WarehouseDTO = {
  id: 8, code: "CN_TEST", name: "測試收件倉", recipient: "測試收件人", phone: "020-12345678", postalCode: "510000", address: "測試省測試路100號\n收件區", isActive: true, isDefault: true, revision: 4, createdAt: "2026-12-16T00:00:00Z", updatedAt: "2026-12-16T00:00:00Z",
};
const mocks = vi.hoisted(() => ({ mutate: vi.fn(), refetch: vi.fn(), invalidate: vi.fn(), rows: [] as WarehouseDTO[], loading: false, error: null as Error | null, pending: false }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ warehouses: { invalidate: mocks.invalidate }, mallAdmin: { products: { invalidate: mocks.invalidate } }, admin: { packages: { list: { invalidate: mocks.invalidate } } }, warehouse: { scanLookup: { invalidate: mocks.invalidate } } }),
  warehouses: {
    adminList: { useQuery: () => ({ data: mocks.rows, isLoading: mocks.loading, error: mocks.error, refetch: mocks.refetch }) },
    save: { useMutation: () => ({ mutate: mocks.mutate, isPending: mocks.pending }) },
    setActive: { useMutation: () => ({ mutate: mocks.mutate, isPending: mocks.pending }) },
    setDefault: { useMutation: () => ({ mutate: mocks.mutate, isPending: mocks.pending }) },
    assignLegacyPackage: { useMutation: () => ({ mutate: mocks.mutate, isPending: mocks.pending }) },
  },
} }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: { fallback: React.ReactNode }) => <>{fallback}</> }));
vi.mock("@/components/brand/FeatureArtwork", () => ({ FeatureHero: ({ title, description, children }: { title: string; description: React.ReactNode; children?: React.ReactNode }) => <header><h1>{title}</h1><p>{description}</p>{children}</header>, FeatureEmpty: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("./v402WA/PageScope", () => ({ WAPageScope: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("./v402WA/core", () => ({ useWACurrent: () => () => true }));
vi.mock("@/components/WarehouseExceptionPanel", () => ({ WarehouseExceptionPanel: () => <div data-existing-exceptions>原異常案件面板</div> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function panel(markup: string, id: string): string {
  const result = markup.match(new RegExp(`<section[^>]*data-admin-work-panel="${id}"[^>]*>`));
  expect(result).not.toBeNull();
  return result![0];
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [fixture]; mocks.loading = false; mocks.error = null; mocks.pending = false;
  vi.stubGlobal("window", { location: { search: "" } });
});
afterEach(() => vi.unstubAllGlobals());

describe("倉庫資料工作接線（真 React 輸出）", () => {
  it("預設先顯示倉庫資料；其他工作保持掛載並 hidden/inert，僅有明確三入口", () => {
    const html = renderToStaticMarkup(<AdminWarehousesContent />);
    expect(panel(html, "warehouses")).not.toContain("hidden");
    for (const id of ["exceptions", "legacy"]) {
      expect(panel(html, id)).toContain('hidden=""');
      expect(panel(html, id)).toContain('inert=""');
    }
    expect(html).toContain("搜尋倉庫資料");
    expect(html).toContain("複製官方倉庫地址模板");
    expect(html).toContain("原異常案件面板");
    expect(html).toContain("確認舊包裹所屬倉庫");
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.refetch).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });

  it("既有 legacyPackageId 直達單筆核對並保留包裹編號，不自動選倉或送出", () => {
    vi.stubGlobal("window", { location: { search: "?legacyPackageId=312" } });
    const html = renderToStaticMarkup(<AdminWarehousesContent />);
    expect(panel(html, "legacy")).not.toContain("hidden");
    expect(panel(html, "warehouses")).toContain('inert=""');
    expect(html).toContain('value="312"');
    expect(html).toContain('<option value="" selected="">請選擇實際作業倉庫</option>');
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("每一工作狀態都只顯示選中內容，但其他內容仍被 React 渲染", () => {
    for (const work of warehouseWorkEntries) {
      const rendered = vi.fn();
      function Content({ id }: { id: string }) { rendered(id); return <input defaultValue={`保留草稿-${id}`} />; }
      const onSelect = vi.fn();
      const html = renderToStaticMarkup(<AdminWorkSections active={work.id} onSelect={onSelect} sections={warehouseWorkEntries.map(entry => ({ ...entry, content: <Content id={entry.id} /> }))} />);
      expect(rendered).toHaveBeenCalledTimes(3);
      for (const entry of warehouseWorkEntries) {
        expect(panel(html, entry.id).includes('hidden=""')).toBe(entry.id !== work.id);
        expect(panel(html, entry.id).includes('inert=""')).toBe(entry.id !== work.id);
        expect(html).toContain(`保留草稿-${entry.id}`);
      }
      expect(onSelect).not.toHaveBeenCalled();
    }
  });

  it("未讀取最新倉庫資料時保留核對表單但禁止指派，純讀取不送出", () => {
    const html = renderToStaticMarkup(<LegacyWarehouseAssignment warehouses={[fixture]} initialPackageId="312" ready={false} onRefresh={mocks.refetch} />);
    expect(html).toContain("最新倉庫資料尚未確認");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>檢視指派確認<\/button>/);
    expect(html).toContain('value="312"');
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("送出中停用舊件欄位与主動作，不建立重送入口", () => {
    mocks.pending = true;
    const html = renderToStaticMarkup(<LegacyWarehouseAssignment warehouses={[fixture]} initialPackageId="312" ready onRefresh={mocks.refetch} />);
    expect(html).toMatch(/<fieldset[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>檢視指派確認<\/button>/);
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("切換離開：純閱讀不確認，未保存可拒絕或保留草稿後離開，處理中不能離開", () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("window", { location: { search: "" }, confirm });
    function getGuard(dirty: boolean, blocked: boolean) {
      let canLeave: () => boolean = () => false;
      function Guard() { canLeave = useAdminLeaveGuard(dirty, blocked); return null; }
      renderToStaticMarkup(<Guard />);
      return canLeave;
    }
    expect(getGuard(false, false)()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    const draft = warehouseDraft(fixture);
    draft.address = "未儲存地址";
    expect(getGuard(warehouseDraftChanged(draft, warehouseDraft(fixture)), false)()).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    expect(getGuard(true, false)()).toBe(true);
    expect(draft.address).toBe("未儲存地址");
    confirm.mockClear();
    expect(getGuard(true, true)()).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});

describe("單筆倉庫 payload、搜尋與未儲存辨識（原契約純函式）", () => {
  it("legacy 直達入口只讀 URL，不推測或送出", () => {
    expect(initialWarehouseWork("")).toBe("warehouses");
    expect(initialWarehouseWork("?legacyPackageId=312")).toBe("legacy");
    expect(initialWarehouseWork("?legacyPackageId=")).toBe("legacy");
  });

  it("搜尋完整倉址、電話、收件人與代碼，不改寫資料及權限範圍", () => {
    expect(filterWarehouseRecords([fixture], " cn_test ")).toEqual([fixture]);
    expect(filterWarehouseRecords([fixture], "100號")).toEqual([fixture]);
    expect(filterWarehouseRecords([fixture], "12345678")).toEqual([fixture]);
    expect(filterWarehouseRecords([fixture], "測試收件人")).toEqual([fixture]);
    expect(filterWarehouseRecords([fixture], "沒有資料")).toEqual([]);
    expect(filterWarehouseRecords([fixture], "")[0]).toBe(fixture);
  });

  it("閱讀或未更改倉库表單不提醒，變更及取消才有 dirty；還原不 dirty", () => {
    const original = warehouseDraft(fixture);
    expect(warehouseDraftChanged(null, null)).toBe(false);
    expect(warehouseDraftChanged({ ...original }, original)).toBe(false);
    expect(warehouseDraftChanged({ ...original, address: "新地址" }, original)).toBe(true);
    expect(warehouseDraftChanged({ ...original, isActive: false }, original)).toBe(true);
    expect(warehouseDraftChanged({ ...original, expectedRevision: 5 }, original)).toBe(false);
    expect(warehouseDraftChanged(warehouseDraft(), warehouseDraft())).toBe(false);
  });

  it("舊包裹只開直達閱讀不 dirty；輸入、選倉及人工核對才 dirty", () => {
    expect(legacyAssignmentHasDraft("312", "312", null, "", false, false)).toBe(false);
    expect(legacyAssignmentHasDraft("313", "312", null, "", false, false)).toBe(true);
    expect(legacyAssignmentHasDraft("312", "312", 8, "", false, false)).toBe(true);
    expect(legacyAssignmentHasDraft("312", "312", null, "核對實物", false, false)).toBe(true);
    expect(legacyAssignmentHasDraft("312", "312", null, "", true, false)).toBe(true);
    expect(legacyAssignmentHasDraft("312", "312", null, "", false, true)).toBe(true);
  });

  it("payload 僅單件、指定目標倉、原 revision 與原因，不新增批次或歸戶欄位", () => {
    expect(legacyAssignmentPayload("312", fixture, " 已核對實物 ")).toEqual({ packageId: 312, warehouseId: 8, expectedRevision: 4, reason: "已核對實物" });
    expect(() => legacyAssignmentPayload("312,313", fixture, "核對")).toThrow("有效的包裹編號");
    expect(() => legacyAssignmentPayload("312", undefined, "核對")).toThrow("已啟用的目標倉庫");
    expect(() => legacyAssignmentPayload("312", { ...fixture, isActive: false }, "核對")).toThrow("已啟用的目標倉庫");
    expect(() => legacyAssignmentPayload("312", fixture, " ")).toThrow();
  });
});
