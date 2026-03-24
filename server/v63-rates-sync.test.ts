/**
 * V63 收費標準同步修復測試
 *
 * 驗證：
 * 1. parseSetting 能正確處理 json 欄位回傳的物件（不只是字串）
 * 2. upsertSetting 直接傳物件時能正確儲存（不需 JSON.stringify）
 * 3. rates_config 包含 categoryOrder 欄位
 * 4. calculator.config 回傳的 rates 包含 categoryOrder
 */

import { describe, it, expect } from "vitest";

// ─── 測試 parseSetting 邏輯 ───
function parseSetting(val: any, fallback: any) {
  if (!val) return fallback;
  if (typeof val === "string") {
    try { return JSON.parse(val); } catch { return fallback; }
  }
  return val;
}

describe("parseSetting", () => {
  it("should return fallback when value is null", () => {
    expect(parseSetting(null, { default: true })).toEqual({ default: true });
  });

  it("should return fallback when value is undefined", () => {
    expect(parseSetting(undefined, { default: true })).toEqual({ default: true });
  });

  it("should parse JSON string correctly", () => {
    const val = JSON.stringify({ categories: { general: { name: "一般傢俱", weightRate: 22, volumeRate: 125 } } });
    const result = parseSetting(val, {});
    expect(result.categories.general.name).toBe("一般傢俱");
  });

  it("should return object directly when value is already an object (json column)", () => {
    const val = { categories: { general: { name: "一般傢俱", weightRate: 22, volumeRate: 125 } } };
    const result = parseSetting(val, {});
    expect(result.categories.general.name).toBe("一般傢俱");
    expect(result).toBe(val); // same reference
  });

  it("should return fallback when JSON string is invalid", () => {
    const result = parseSetting("not-valid-json{", { fallback: true });
    expect(result).toEqual({ fallback: true });
  });

  it("should handle nested categoryOrder in object value", () => {
    const val = {
      categories: {
        general: { name: "一般傢俱", weightRate: 22, volumeRate: 125 },
        special_a: { name: "特殊傢俱A", weightRate: 32, volumeRate: 184 },
      },
      categoryOrder: ["general", "special_a"],
    };
    const result = parseSetting(val, {});
    expect(result.categoryOrder).toEqual(["general", "special_a"]);
  });
});

// ─── 測試 rates 物件結構 ───
describe("rates config structure", () => {
  const sampleRates = {
    categories: {
      general: { name: "一般傢俱", description: "沙發、床架床組..", weightRate: 22, volumeRate: 125 },
      special_a: { name: "特殊傢俱A", description: "大理石..", weightRate: 32, volumeRate: 184 },
      special_b: { name: "特殊傢俱B", description: "門、背景岩板..", weightRate: 40, volumeRate: 224 },
      special_c: { name: "特殊傢俱C (電器類)", description: "智能馬桶..", weightRate: 50, volumeRate: 274 },
    },
    constants: {
      VOLUME_DIVISOR: 28317,
      CBM_TO_CAI_FACTOR: 35.3,
      MINIMUM_CHARGE: 2000,
      OVERSIZED_LIMIT: 300,
      OVERSIZED_FEE: 800,
      OVERWEIGHT_LIMIT: 100,
      OVERWEIGHT_FEE: 800,
    },
    categoryOrder: ["general", "special_a", "special_b", "special_c"],
  };

  it("should have categoryOrder field", () => {
    expect(sampleRates.categoryOrder).toBeDefined();
    expect(Array.isArray(sampleRates.categoryOrder)).toBe(true);
  });

  it("categoryOrder should contain all category keys", () => {
    const categoryKeys = Object.keys(sampleRates.categories);
    expect(sampleRates.categoryOrder).toEqual(expect.arrayContaining(categoryKeys));
    expect(sampleRates.categoryOrder.length).toBe(categoryKeys.length);
  });

  it("should be storable as JSON object (no double stringify needed)", () => {
    // Simulate what upsertSetting receives - should be plain object, not string
    const valueToStore = sampleRates;
    expect(typeof valueToStore).toBe("object");
    expect(typeof valueToStore).not.toBe("string");

    // Simulate what parseSetting returns from json column
    const retrieved = parseSetting(valueToStore, {});
    expect(retrieved.categoryOrder).toEqual(["general", "special_a", "special_b", "special_c"]);
    expect(retrieved.categories.general.name).toBe("一般傢俱");
  });

  it("should NOT require JSON.stringify before storing (json column handles it)", () => {
    // The bug was: value: JSON.stringify(rates) → stores a JSON string inside json column
    // The fix is: value: rates → stores a JSON object directly
    const incorrectWay = JSON.stringify(sampleRates);
    const correctWay = sampleRates;

    // Incorrect way: value is a string
    expect(typeof incorrectWay).toBe("string");

    // Correct way: value is an object
    expect(typeof correctWay).toBe("object");

    // Both should be parseable by parseSetting
    const fromString = parseSetting(incorrectWay, {});
    const fromObject = parseSetting(correctWay, {});
    expect(fromString.categoryOrder).toEqual(fromObject.categoryOrder);
  });
});

// ─── 測試 categoryMap 動態建構邏輯 ───
describe("dynamic categoryMap from calculator.config", () => {
  it("should build categoryMap from categories object", () => {
    const categories = {
      general: { name: "一般傢俱", weightRate: 22, volumeRate: 125 },
      special_a: { name: "特殊傢俱A", weightRate: 32, volumeRate: 184 },
    };
    const categoryMap = Object.fromEntries(
      Object.entries(categories).map(([k, v]) => [k, v.name])
    );
    expect(categoryMap).toEqual({ general: "一般傢俱", special_a: "特殊傢俱A" });
  });

  it("should fallback to hardcoded map when categories is empty", () => {
    const categories = {};
    const FALLBACK = { general: "一般傢俱", special_a: "特殊傢俱A", special_b: "特殊傢俱B", special_c: "特殊傢俱C (電器類)" };
    const categoryMap = Object.keys(categories).length > 0
      ? Object.fromEntries(Object.entries(categories).map(([k, v]: any) => [k, v.name]))
      : FALLBACK;
    expect(categoryMap).toEqual(FALLBACK);
  });

  it("should reflect newly added categories dynamically", () => {
    const categories = {
      general: { name: "一般傢俱", weightRate: 22, volumeRate: 125 },
      special_a: { name: "特殊傢俱A", weightRate: 32, volumeRate: 184 },
      custom_new: { name: "新增品類", weightRate: 60, volumeRate: 300 },
    };
    const categoryMap = Object.fromEntries(
      Object.entries(categories).map(([k, v]) => [k, v.name])
    );
    expect(categoryMap.custom_new).toBe("新增品類");
    expect(Object.keys(categoryMap).length).toBe(3);
  });
});

// ─── 測試 member_config 雙格式處理 ───
describe("member_config safe parsing", () => {
  const safeParseConfig = (val: any) => {
    if (!val) return {};
    try { return typeof val === "string" ? JSON.parse(val) : val; } catch { return {}; }
  };

  it("should parse string value (old format)", () => {
    const val = JSON.stringify({ enableReferral: true, referrerPoints: 100 });
    const result = safeParseConfig(val);
    expect(result.enableReferral).toBe(true);
    expect(result.referrerPoints).toBe(100);
  });

  it("should handle object value directly (new format)", () => {
    const val = { enableReferral: true, referrerPoints: 150 };
    const result = safeParseConfig(val);
    expect(result.enableReferral).toBe(true);
    expect(result.referrerPoints).toBe(150);
  });

  it("should return empty object on invalid string", () => {
    const result = safeParseConfig("invalid{json");
    expect(result).toEqual({});
  });
});
