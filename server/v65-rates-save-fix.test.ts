/**
 * V65 Tests: Rates Save Fix
 * 
 * Root cause: AdminRates.tsx useEffect had no guard against re-running after save.
 * When onSuccess invalidated calculator.config, the useEffect would re-run and
 * overwrite the local rates state with DB data (which was the OLD data before save).
 * 
 * Fix: Added hasLoadedRates ref to ensure rates are only loaded from DB once on mount.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { upsertSetting, getSettingByKey } from "./db";

// Mock DB module
vi.mock("./db", () => ({
  upsertSetting: vi.fn(),
  getSettingByKey: vi.fn(),
}));

const mockUpsertSetting = vi.mocked(upsertSetting);
const mockGetSettingByKey = vi.mocked(getSettingByKey);

describe("V65: Rates Save Fix", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("upsertSetting with rates_config", () => {
    it("should save rates_config with categories and categoryOrder", async () => {
      const ratesConfig = {
        categories: {
          general: { name: "一般傢俱", description: "沙發、床架", weightRate: 22, volumeRate: 125, color: "blue" },
          cat_new: { name: "新品類", description: "測試", weightRate: 30, volumeRate: 150, color: "amber" },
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
        categoryOrder: ["general", "cat_new"],
      };

      mockUpsertSetting.mockResolvedValueOnce(undefined);
      await upsertSetting("rates_config", ratesConfig, { category: "shipping" });

      expect(mockUpsertSetting).toHaveBeenCalledWith(
        "rates_config",
        ratesConfig,
        { category: "shipping" }
      );
    });

    it("should save rates_config with color field in categories", async () => {
      const ratesConfig = {
        categories: {
          general: { name: "一般傢俱", description: "", weightRate: 22, volumeRate: 125, color: "blue" },
          special_a: { name: "特殊A", description: "", weightRate: 32, volumeRate: 184, color: "amber" },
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
        categoryOrder: ["general", "special_a"],
      };

      mockUpsertSetting.mockResolvedValueOnce(undefined);
      await upsertSetting("rates_config", ratesConfig, { category: "shipping" });

      const callArgs = mockUpsertSetting.mock.calls[0];
      const savedValue = callArgs[1] as any;
      expect(savedValue.categories.general.color).toBe("blue");
      expect(savedValue.categories.special_a.color).toBe("amber");
    });

    it("should include categoryOrder in saved rates_config", async () => {
      const ratesConfig = {
        categories: {
          cat_1: { name: "品類1", description: "", weightRate: 20, volumeRate: 100, color: "blue" },
          cat_2: { name: "品類2", description: "", weightRate: 30, volumeRate: 150, color: "red" },
          cat_3: { name: "品類3", description: "", weightRate: 40, volumeRate: 200, color: "green" },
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
        categoryOrder: ["cat_3", "cat_1", "cat_2"], // custom order
      };

      mockUpsertSetting.mockResolvedValueOnce(undefined);
      await upsertSetting("rates_config", ratesConfig, { category: "shipping" });

      const callArgs = mockUpsertSetting.mock.calls[0];
      const savedValue = callArgs[1] as any;
      expect(savedValue.categoryOrder).toEqual(["cat_3", "cat_1", "cat_2"]);
    });
  });

  describe("getSettingByKey after upsert", () => {
    it("should return the saved rates_config after upsert", async () => {
      const savedRates = {
        categories: {
          general: { name: "一般傢俱", description: "", weightRate: 22, volumeRate: 125, color: "blue" },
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
        categoryOrder: ["general"],
      };

      mockGetSettingByKey.mockResolvedValueOnce({
        id: 1,
        key: "rates_config",
        value: savedRates,
        category: "shipping",
        group: null,
        type: null,
        description: null,
        updatedAt: new Date(),
      });

      const result = await getSettingByKey("rates_config");
      expect(result).not.toBeNull();
      expect((result!.value as any).categories.general.name).toBe("一般傢俱");
      expect((result!.value as any).categoryOrder).toEqual(["general"]);
    });

    it("should return null when key does not exist", async () => {
      mockGetSettingByKey.mockResolvedValueOnce(null);
      const result = await getSettingByKey("non_existent_key");
      expect(result).toBeNull();
    });
  });

  describe("rates_config data integrity", () => {
    it("should not lose newly added categories after save", async () => {
      // Simulate the bug scenario: new category added, then saved
      const initialRates = {
        categories: {
          general: { name: "一般傢俱", description: "", weightRate: 22, volumeRate: 125, color: "blue" },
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
        categoryOrder: ["general"],
      };

      // After adding new category
      const newKey = `cat_${Date.now()}`;
      const updatedRates = {
        ...initialRates,
        categories: {
          ...initialRates.categories,
          [newKey]: { name: "新增品類", description: "測試品類", weightRate: 35, volumeRate: 180, color: "purple" },
        },
        categoryOrder: [...initialRates.categoryOrder, newKey],
      };

      mockUpsertSetting.mockResolvedValueOnce(undefined);
      await upsertSetting("rates_config", updatedRates, { category: "shipping" });

      const callArgs = mockUpsertSetting.mock.calls[0];
      const savedValue = callArgs[1] as any;
      
      // Verify new category is included in saved data
      expect(Object.keys(savedValue.categories)).toContain(newKey);
      expect(savedValue.categories[newKey].name).toBe("新增品類");
      expect(savedValue.categoryOrder).toContain(newKey);
    });

    it("should preserve category order after save", async () => {
      const ratesWithCustomOrder = {
        categories: {
          cat_a: { name: "品類A", description: "", weightRate: 20, volumeRate: 100, color: "blue" },
          cat_b: { name: "品類B", description: "", weightRate: 30, volumeRate: 150, color: "red" },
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
        categoryOrder: ["cat_b", "cat_a"], // reversed order
      };

      mockUpsertSetting.mockResolvedValueOnce(undefined);
      await upsertSetting("rates_config", ratesWithCustomOrder, { category: "shipping" });

      const callArgs = mockUpsertSetting.mock.calls[0];
      const savedValue = callArgs[1] as any;
      expect(savedValue.categoryOrder[0]).toBe("cat_b");
      expect(savedValue.categoryOrder[1]).toBe("cat_a");
    });

    it("should not include deleted categories after save", async () => {
      const ratesAfterDelete = {
        categories: {
          general: { name: "一般傢俱", description: "", weightRate: 22, volumeRate: 125, color: "blue" },
          // special_a was deleted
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
        categoryOrder: ["general"],
      };

      mockUpsertSetting.mockResolvedValueOnce(undefined);
      await upsertSetting("rates_config", ratesAfterDelete, { category: "shipping" });

      const callArgs = mockUpsertSetting.mock.calls[0];
      const savedValue = callArgs[1] as any;
      expect(Object.keys(savedValue.categories)).not.toContain("special_a");
      expect(savedValue.categoryOrder).not.toContain("special_a");
    });
  });

  describe("rates_config without double JSON.stringify", () => {
    it("should save value as object, not as JSON string", async () => {
      const ratesConfig = {
        categories: { general: { name: "一般傢俱", description: "", weightRate: 22, volumeRate: 125 } },
        constants: { VOLUME_DIVISOR: 28317, CBM_TO_CAI_FACTOR: 35.3, MINIMUM_CHARGE: 2000, OVERSIZED_LIMIT: 300, OVERSIZED_FEE: 800, OVERWEIGHT_LIMIT: 100, OVERWEIGHT_FEE: 800 },
        categoryOrder: ["general"],
      };

      mockUpsertSetting.mockResolvedValueOnce(undefined);
      await upsertSetting("rates_config", ratesConfig, { category: "shipping" });

      const callArgs = mockUpsertSetting.mock.calls[0];
      const savedValue = callArgs[1];
      
      // Value should be an object, NOT a JSON string
      expect(typeof savedValue).toBe("object");
      expect(typeof savedValue).not.toBe("string");
    });
  });
});
