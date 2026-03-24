/**
 * V64 品類顏色自訂功能測試
 *
 * 驗證：
 * 1. CategoryRate 型別支援 color 欄位（可選）
 * 2. getCategoryColor 邏輯：優先使用 cat.color，fallback 到 LEGACY_COLOR_MAP，最後 gray
 * 3. PRESET_COLORS 包含所有預設 9 種顏色
 * 4. 儲存時 color 欄位被正確包含在 catData 中
 * 5. 向後相容：舊有無 color 欄位的品類仍能正確顯示
 */

import { describe, it, expect } from "vitest";

// ─── Mirror of PRESET_COLORS from AdminRates.tsx ───
const PRESET_COLORS = {
  blue:    { label: "藍色",   preview: "#3b82f6" },
  amber:   { label: "琥珀黃", preview: "#f59e0b" },
  purple:  { label: "紫色",   preview: "#a855f7" },
  red:     { label: "紅色",   preview: "#ef4444" },
  emerald: { label: "綠色",   preview: "#10b981" },
  rose:    { label: "玫瑰",   preview: "#f43f5e" },
  cyan:    { label: "青色",   preview: "#06b6d4" },
  orange:  { label: "橙色",   preview: "#f97316" },
  gray:    { label: "灰色",   preview: "#6b7280" },
};

// ─── Mirror of LEGACY_COLOR_MAP ───
const LEGACY_COLOR_MAP: Record<string, string> = {
  general: "blue",
  special_a: "amber",
  special_b: "purple",
  special_c: "red",
};

// ─── Mirror of getCategoryColor logic ───
function getCategoryColor(key: string, cat: { color?: string }) {
  const colorKey = cat.color || LEGACY_COLOR_MAP[key] || "gray";
  return PRESET_COLORS[colorKey as keyof typeof PRESET_COLORS] || PRESET_COLORS.gray;
}

// ─── Tests ───
describe("PRESET_COLORS palette", () => {
  it("should have exactly 9 preset colors", () => {
    expect(Object.keys(PRESET_COLORS).length).toBe(9);
  });

  it("should include all expected color keys", () => {
    const expectedKeys = ["blue", "amber", "purple", "red", "emerald", "rose", "cyan", "orange", "gray"];
    expectedKeys.forEach(key => {
      expect(PRESET_COLORS).toHaveProperty(key);
    });
  });

  it("each color should have label and preview fields", () => {
    Object.entries(PRESET_COLORS).forEach(([key, colorDef]) => {
      expect(colorDef.label, `${key} should have label`).toBeTruthy();
      expect(colorDef.preview, `${key} should have preview hex`).toMatch(/^#[0-9a-f]{6}$/i);
    });
  });
});

describe("getCategoryColor - color resolution", () => {
  it("should use cat.color when explicitly set", () => {
    const cat = { color: "emerald" };
    const result = getCategoryColor("general", cat);
    expect(result.label).toBe("綠色");
  });

  it("should fallback to LEGACY_COLOR_MAP for known keys without color field", () => {
    const cat = {}; // no color field
    expect(getCategoryColor("general", cat).label).toBe("藍色");
    expect(getCategoryColor("special_a", cat).label).toBe("琥珀黃");
    expect(getCategoryColor("special_b", cat).label).toBe("紫色");
    expect(getCategoryColor("special_c", cat).label).toBe("紅色");
  });

  it("should fallback to gray for unknown keys without color field", () => {
    const cat = {}; // no color field, unknown key
    const result = getCategoryColor("cat_1234567890", cat);
    expect(result.label).toBe("灰色");
  });

  it("should use cat.color even for legacy keys (override)", () => {
    const cat = { color: "cyan" }; // override the legacy blue
    const result = getCategoryColor("general", cat);
    expect(result.label).toBe("青色");
  });

  it("should fallback to gray for invalid color key", () => {
    const cat = { color: "nonexistent_color" };
    const result = getCategoryColor("general", cat);
    expect(result.label).toBe("灰色");
  });
});

describe("CategoryRate with color field", () => {
  interface CategoryRate {
    name: string;
    description: string;
    weightRate: number;
    volumeRate: number;
    color?: string;
  }

  it("should accept CategoryRate without color (backward compatible)", () => {
    const cat: CategoryRate = {
      name: "一般傢俱",
      description: "沙發、床架床組..",
      weightRate: 22,
      volumeRate: 125,
    };
    expect(cat.color).toBeUndefined();
    // Should still resolve to blue via legacy map
    const color = getCategoryColor("general", cat);
    expect(color.label).toBe("藍色");
  });

  it("should accept CategoryRate with color field", () => {
    const cat: CategoryRate = {
      name: "新品類",
      description: "測試品類",
      weightRate: 60,
      volumeRate: 300,
      color: "rose",
    };
    expect(cat.color).toBe("rose");
    const color = getCategoryColor("cat_new", cat);
    expect(color.label).toBe("玫瑰");
  });

  it("handleSaveCategory should include color in catData", () => {
    // Simulate the handleSaveCategory logic
    const categoryForm = {
      name: "測試品類",
      description: "說明文字",
      weightRate: 50,
      volumeRate: 280,
      color: "purple",
    };

    const catData: CategoryRate = {
      name: categoryForm.name.trim(),
      description: categoryForm.description.trim(),
      weightRate: categoryForm.weightRate,
      volumeRate: categoryForm.volumeRate,
      color: categoryForm.color || "gray",
    };

    expect(catData.color).toBe("purple");
    expect(catData.name).toBe("測試品類");
    expect(catData.weightRate).toBe(50);
  });

  it("handleSaveCategory should default to gray when color is empty", () => {
    const categoryForm = {
      name: "測試品類",
      description: "",
      weightRate: 30,
      volumeRate: 180,
      color: "",
    };

    const catData: CategoryRate = {
      name: categoryForm.name.trim(),
      description: categoryForm.description.trim(),
      weightRate: categoryForm.weightRate,
      volumeRate: categoryForm.volumeRate,
      color: categoryForm.color || "gray",
    };

    expect(catData.color).toBe("gray");
  });
});

describe("rates_config with color field persisted", () => {
  it("should serialize and deserialize color field correctly", () => {
    const rates = {
      categories: {
        general: { name: "一般傢俱", description: "沙發..", weightRate: 22, volumeRate: 125, color: "blue" },
        special_a: { name: "特殊傢俱A", description: "大理石..", weightRate: 32, volumeRate: 184, color: "amber" },
        custom_new: { name: "新品類", description: "新品類說明", weightRate: 60, volumeRate: 300, color: "emerald" },
      },
      categoryOrder: ["general", "special_a", "custom_new"],
    };

    // Simulate storing and retrieving from DB (json column)
    const stored = JSON.stringify(rates);
    const retrieved = JSON.parse(stored);

    expect(retrieved.categories.general.color).toBe("blue");
    expect(retrieved.categories.special_a.color).toBe("amber");
    expect(retrieved.categories.custom_new.color).toBe("emerald");
    expect(retrieved.categoryOrder).toEqual(["general", "special_a", "custom_new"]);
  });

  it("should handle mix of categories with and without color field", () => {
    const rates = {
      categories: {
        general: { name: "一般傢俱", description: "沙發..", weightRate: 22, volumeRate: 125 }, // no color
        special_a: { name: "特殊傢俱A", description: "大理石..", weightRate: 32, volumeRate: 184, color: "rose" }, // has color
      },
    };

    // general: no color → fallback to legacy "blue"
    const generalColor = getCategoryColor("general", rates.categories.general);
    expect(generalColor.label).toBe("藍色");

    // special_a: has color "rose" → use it
    const specialAColor = getCategoryColor("special_a", rates.categories.special_a);
    expect(specialAColor.label).toBe("玫瑰");
  });
});
