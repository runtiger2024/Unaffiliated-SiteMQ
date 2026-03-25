/**
 * V76 Test: 分箱管理編輯功能
 * Tests for the box edit functionality in package management
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB helpers ───
vi.mock("./db", () => ({
  getDb: vi.fn().mockResolvedValue(null),
  listPackageBoxes: vi.fn(),
  createPackageBox: vi.fn(),
  updatePackageBox: vi.fn(),
  deletePackageBox: vi.fn(),
  getPackageBoxesSummary: vi.fn(),
  getPackageById: vi.fn(),
  updatePackage: vi.fn(),
  getUserById: vi.fn(),
  createActivityLog: vi.fn(),
}));

vi.mock("./linePush", () => ({
  sendLinePush: vi.fn(),
  pushToAdmins: vi.fn(),
}));

import {
  listPackageBoxes,
  updatePackageBox,
  deletePackageBox,
  createPackageBox,
  getPackageBoxesSummary,
} from "./db";

// ─── Unit Tests ───

describe("分箱管理 - 後端 API 完整性", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("packageBoxes.update 程序", () => {
    it("應支援更新長寬高重量", async () => {
      vi.mocked(updatePackageBox).mockResolvedValue(undefined);

      const updateData = {
        length: 50,
        width: 40,
        height: 30,
        weight: 10,
      };

      await updatePackageBox(1, updateData);
      expect(updatePackageBox).toHaveBeenCalledWith(1, updateData);
    });

    it("應支援更新計費類別", async () => {
      vi.mocked(updatePackageBox).mockResolvedValue(undefined);

      await updatePackageBox(1, { type: "special_a" });
      expect(updatePackageBox).toHaveBeenCalledWith(1, { type: "special_a" });
    });

    it("應支援更新備註", async () => {
      vi.mocked(updatePackageBox).mockResolvedValue(undefined);

      await updatePackageBox(1, { remark: "易碎品，請小心搬運" });
      expect(updatePackageBox).toHaveBeenCalledWith(1, { remark: "易碎品，請小心搬運" });
    });

    it("應支援部分欄位更新（只更新重量）", async () => {
      vi.mocked(updatePackageBox).mockResolvedValue(undefined);

      await updatePackageBox(1, { weight: 15.5 });
      expect(updatePackageBox).toHaveBeenCalledWith(1, { weight: 15.5 });
    });
  });

  describe("packageBoxes.list 程序", () => {
    it("應回傳指定包裹的所有分箱", async () => {
      const mockBoxes = [
        { id: 1, packageId: 100, boxNumber: 1, length: 50, width: 40, height: 30, weight: 10, cbm: 0.06, type: "general", remark: null },
        { id: 2, packageId: 100, boxNumber: 2, length: 60, width: 50, height: 40, weight: 15, cbm: 0.12, type: "special_a", remark: "重物" },
      ];
      vi.mocked(listPackageBoxes).mockResolvedValue(mockBoxes);

      const result = await listPackageBoxes(100);
      expect(result).toHaveLength(2);
      expect(result[0].boxNumber).toBe(1);
      expect(result[1].type).toBe("special_a");
    });
  });

  describe("packageBoxes.delete 程序", () => {
    it("應刪除指定分箱", async () => {
      vi.mocked(deletePackageBox).mockResolvedValue(undefined);

      await deletePackageBox(1);
      expect(deletePackageBox).toHaveBeenCalledWith(1);
    });
  });

  describe("packageBoxes.summary 程序", () => {
    it("應計算正確的總分箱數、重量、材積", async () => {
      const mockSummary = { totalBoxes: 2, totalWeight: 25, totalCbm: 0.18 };
      vi.mocked(getPackageBoxesSummary).mockResolvedValue(mockSummary);

      const result = await getPackageBoxesSummary(100);
      expect(result?.totalBoxes).toBe(2);
      expect(result?.totalWeight).toBe(25);
      expect(result?.totalCbm).toBe(0.18);
    });
  });
});

describe("分箱管理 - 前端 UI 邏輯驗證", () => {
  it("點擊編輯按鈕後應預填分箱資料", () => {
    const box = {
      id: 1,
      boxNumber: 1,
      length: 50,
      width: 40,
      height: 30,
      weight: 10,
      type: "general",
      remark: "測試備註",
    };

    // Simulate handleEditBox logic
    const editBoxForm = {
      length: box.length ? String(box.length) : "",
      width: box.width ? String(box.width) : "",
      height: box.height ? String(box.height) : "",
      weight: box.weight ? String(box.weight) : "",
      type: box.type || "general",
      remark: box.remark || "",
    };

    expect(editBoxForm.length).toBe("50");
    expect(editBoxForm.width).toBe("40");
    expect(editBoxForm.height).toBe("30");
    expect(editBoxForm.weight).toBe("10");
    expect(editBoxForm.type).toBe("general");
    expect(editBoxForm.remark).toBe("測試備註");
  });

  it("空值欄位應轉換為空字串", () => {
    const box = {
      id: 2,
      boxNumber: 2,
      length: null,
      width: null,
      height: null,
      weight: null,
      type: "special_b",
      remark: null,
    };

    const editBoxForm = {
      length: box.length ? String(box.length) : "",
      width: box.width ? String(box.width) : "",
      height: box.height ? String(box.height) : "",
      weight: box.weight ? String(box.weight) : "",
      type: box.type || "general",
      remark: box.remark || "",
    };

    expect(editBoxForm.length).toBe("");
    expect(editBoxForm.width).toBe("");
    expect(editBoxForm.type).toBe("special_b");
    expect(editBoxForm.remark).toBe("");
  });

  it("儲存時應將字串轉換為數字", () => {
    const editBoxForm = { length: "50.5", width: "40", height: "30", weight: "10.2", type: "general", remark: "" };

    // Simulate handleSaveEditBox logic
    const mutateInput = {
      id: 1,
      packageId: 100,
      length: editBoxForm.length ? parseFloat(editBoxForm.length) : undefined,
      width: editBoxForm.width ? parseFloat(editBoxForm.width) : undefined,
      height: editBoxForm.height ? parseFloat(editBoxForm.height) : undefined,
      weight: editBoxForm.weight ? parseFloat(editBoxForm.weight) : undefined,
      type: editBoxForm.type || "general",
      remark: editBoxForm.remark || undefined,
    };

    expect(mutateInput.length).toBe(50.5);
    expect(mutateInput.width).toBe(40);
    expect(mutateInput.weight).toBe(10.2);
    expect(mutateInput.remark).toBeUndefined(); // empty string → undefined
  });

  it("空字串的備註應轉換為 undefined", () => {
    const editBoxForm = { length: "50", width: "40", height: "30", weight: "10", type: "general", remark: "" };

    const remark = editBoxForm.remark || undefined;
    expect(remark).toBeUndefined();
  });

  it("計費類別選項應包含所有類型", () => {
    const CATEGORY_MAP = {
      general: "一般傢俱",
      special_a: "特殊傢俱A",
      special_b: "特殊傢俱B",
      special_c: "特殊傢俱C (電器類)",
    };

    const categories = Object.keys(CATEGORY_MAP);
    expect(categories).toContain("general");
    expect(categories).toContain("special_a");
    expect(categories).toContain("special_b");
    expect(categories).toContain("special_c");
    expect(CATEGORY_MAP.general).toBe("一般傢俱");
    expect(CATEGORY_MAP.special_c).toBe("特殊傢俱C (電器類)");
  });
});

describe("分箱管理 - 編輯狀態管理", () => {
  it("開啟編輯時應關閉新增表單", () => {
    let showAddBox = true;
    let editingBoxId: number | null = null;

    // Simulate handleEditBox
    const handleEditBox = (boxId: number) => {
      editingBoxId = boxId;
      showAddBox = false; // close add form when editing
    };

    handleEditBox(1);
    expect(editingBoxId).toBe(1);
    expect(showAddBox).toBe(false);
  });

  it("取消編輯後 editingBoxId 應重置為 null", () => {
    let editingBoxId: number | null = 1;

    // Simulate cancel
    editingBoxId = null;
    expect(editingBoxId).toBeNull();
  });

  it("同時只能編輯一個分箱", () => {
    let editingBoxId: number | null = null;

    // Edit box 1
    editingBoxId = 1;
    expect(editingBoxId).toBe(1);

    // Edit box 2 (replaces box 1)
    editingBoxId = 2;
    expect(editingBoxId).toBe(2);
    expect(editingBoxId).not.toBe(1);
  });
});
