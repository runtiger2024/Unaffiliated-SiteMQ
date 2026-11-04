import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_BILLING_CATEGORY_LABELS,
  resolveBillingCategoryLabel,
  type BillingCategoryDefinitions,
} from "../shared/billingCategoryLabels";
import { BILLING_CATEGORY_MAP, billingCategoryLabel } from "../client/src/lib/statusMaps";
import { useBillingCategoryLabel } from "../client/src/hooks/useBillingCategoryLabel";

const { configQuery } = vi.hoisted(() => ({ configQuery: vi.fn() }));
vi.mock("@/lib/trpc", () => ({
  trpc: { calculator: { config: { useQuery: configQuery } } },
}));

const seaCategoryId = "cat_1774362367040";
const machineryCategoryId = "cat_1774362367041";
const categories: BillingCategoryDefinitions = {
  [seaCategoryId]: { name: "海快包裹(不包稅)" },
  [machineryCategoryId]: { name: "大型機械設備" },
};

const packagesSource = readFileSync(resolve(import.meta.dirname, "../client/src/pages/dashboard/Packages.tsx"), "utf8");
const shipmentsSource = readFileSync(resolve(import.meta.dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf8");

function HookLabel({ category }: { category: string | null | undefined }) {
  const label = useBillingCategoryLabel();
  return createElement("span", null, label(category));
}

function renderHookLabel(category: string | null | undefined) {
  return renderToStaticMarkup(createElement(HookLabel, { category }));
}

describe("V388 動態計費品類純顯示解析", () => {
  it("正式海快 ID 依設定顯示海快包裹(不包稅)，另一 cat ID 顯示不同機械名稱", () => {
    expect(resolveBillingCategoryLabel(seaCategoryId, categories)).toBe("海快包裹(不包稅)");
    expect(resolveBillingCategoryLabel(machineryCategoryId, categories)).toBe("大型機械設備");
    expect(resolveBillingCategoryLabel(machineryCategoryId, categories)).not.toBe("海快包裹(不包稅)");
  });

  it("cat ID 沒有固定運輸含義，同一 ID 改名後採用最新設定", () => {
    expect(resolveBillingCategoryLabel(seaCategoryId, {
      [seaCategoryId]: { name: "特殊機械（新名稱）" },
    })).toBe("特殊機械（新名稱）");
  });

  it("name 優先於 label，並清除鍵與名稱兩端空白", () => {
    expect(resolveBillingCategoryLabel(` ${seaCategoryId} `, {
      [seaCategoryId]: { name: " 海快包裹(不包稅) ", label: "舊名稱" },
    })).toBe("海快包裹(不包稅)");
  });

  it.each([undefined, null, "", "   ", 123, {}, seaCategoryId, machineryCategoryId, "CAT_INTERNAL_123"])(
    "name 為無效值或內部 ID %j 時採用可讀 label",
    name => {
      expect(resolveBillingCategoryLabel(seaCategoryId, {
        [seaCategoryId]: { name, label: " 海快包裹(不包稅) " },
      })).toBe("海快包裹(不包稅)");
    },
  );

  it.each([seaCategoryId, machineryCategoryId, "cat_ABC_123", "CAT_INTERNAL_123"])(
    "name/label 皆為內部 ID %s 時不洩露代碼",
    name => {
      expect(resolveBillingCategoryLabel(seaCategoryId, {
        [seaCategoryId]: { name, label: machineryCategoryId },
      })).toBe("類別名稱待同步");
    },
  );

  it("拒絕和自訂鍵相同的 name/label", () => {
    expect(resolveBillingCategoryLabel("custom_fragile", {
      custom_fragile: { name: "custom_fragile", label: "custom_fragile" },
    })).toBe("類別名稱待同步");
  });

  it("自訂鍵可用 label 名稱，預設品類也允許設定名稱覆蓋", () => {
    expect(resolveBillingCategoryLabel("custom_fragile", {
      custom_fragile: { label: "易碎客製品" },
    })).toBe("易碎客製品");
    expect(resolveBillingCategoryLabel("general", {
      general: { name: "一般傢俱（新名稱）" },
    })).toBe("一般傢俱（新名稱）");
  });

  it.each([undefined, null, {}])("缺少品類設定 %j 時保留預設標籤，未知 ID 提示待同步", definitions => {
    expect(resolveBillingCategoryLabel("general", definitions)).toBe("一般傢俱");
    expect(resolveBillingCategoryLabel("special_equipment", definitions)).toBe("特殊設備（機械類）");
    expect(resolveBillingCategoryLabel(seaCategoryId, definitions)).toBe("類別名稱待同步");
    expect(resolveBillingCategoryLabel("custom_fragile", definitions)).toBe("類別名稱待同步");
  });

  it.each([undefined, null, "", "   ", "\t\n"])("空品類 %j 顯示未設定", category => {
    expect(resolveBillingCategoryLabel(category, categories)).toBe("未設定");
  });

  it("缺少名稱或 label 非字串時對未知品類採用安全備援", () => {
    expect(resolveBillingCategoryLabel(seaCategoryId, { [seaCategoryId]: {} })).toBe("類別名稱待同步");
    expect(resolveBillingCategoryLabel(seaCategoryId, {
      [seaCategoryId]: { name: false, label: { text: "海快" } },
    })).toBe("類別名稱待同步");
    expect(resolveBillingCategoryLabel("special_equipment", {
      special_equipment: { name: "special_equipment" },
    })).toBe("特殊設備（機械類）");
  });

  it("保留既有中文費用明細快照名稱，但不接受 cat_ 前綴偽裝名稱", () => {
    expect(resolveBillingCategoryLabel(" 海快包裹(不包稅) ")).toBe("海快包裹(不包稅)");
    expect(resolveBillingCategoryLabel("特殊設備（機械類）", categories)).toBe("特殊設備（機械類）");
    expect(resolveBillingCategoryLabel("cat_海快包裹")).toBe("類別名稱待同步");
  });

  it("只查 categories 的 own property，不採用原型繼承設定", () => {
    const inherited: BillingCategoryDefinitions = Object.create(categories);
    inherited[machineryCategoryId] = { name: "自有機械品類" };
    expect(resolveBillingCategoryLabel(seaCategoryId, inherited)).toBe("類別名稱待同步");
    expect(resolveBillingCategoryLabel(machineryCategoryId, inherited)).toBe("自有機械品類");
  });

  it.each(["toString", "constructor", "__proto__", "hasOwnProperty"])(
    "預設與設定原型鍵 %s 不可當作品類名稱",
    category => {
      expect(resolveBillingCategoryLabel(category)).toBe("類別名稱待同步");
      expect(resolveBillingCategoryLabel(category, {})).toBe("類別名稱待同步");
    },
  );

  it("支援無原型設定與自有特殊鍵，不依賴設定本身的 hasOwnProperty", () => {
    const ownDefinitions: BillingCategoryDefinitions = Object.create(null);
    ownDefinitions.hasOwnProperty = { name: "自有品類名稱" };
    ownDefinitions.__proto__ = { label: "特殊自有品類" };
    expect(resolveBillingCategoryLabel("hasOwnProperty", ownDefinitions)).toBe("自有品類名稱");
    expect(resolveBillingCategoryLabel("__proto__", ownDefinitions)).toBe("特殊自有品類");
  });

  it("statusMaps 與 shared 預設表及解析函式一致，含特殊設備", () => {
    expect(BILLING_CATEGORY_MAP).toBe(DEFAULT_BILLING_CATEGORY_LABELS);
    expect(billingCategoryLabel).toBe(resolveBillingCategoryLabel);
    for (const [key, name] of Object.entries(DEFAULT_BILLING_CATEGORY_LABELS)) {
      expect(billingCategoryLabel(key)).toBe(name);
    }
    expect(billingCategoryLabel(seaCategoryId, categories)).toBe("海快包裹(不包稅)");
  });

  it("解析不修改品類鍵、設定費率、金額或物流狀態", () => {
    const definition = Object.freeze({ name: "海快包裹(不包稅)", weightRate: 22, volumeRate: 125 });
    const definitions = Object.freeze({ [seaCategoryId]: definition });
    const breakdown = Object.freeze({ type: seaCategoryId, rawFee: 500, finalFee: 500, status: "RECEIVED" });
    expect(resolveBillingCategoryLabel(breakdown.type, definitions)).toBe("海快包裹(不包稅)");
    expect(definitions[seaCategoryId]).toEqual({ name: "海快包裹(不包稅)", weightRate: 22, volumeRate: 125 });
    expect(breakdown).toEqual({ type: seaCategoryId, rawFee: 500, finalFee: 500, status: "RECEIVED" });
  });
});

describe("V388 會員網站動態品類 hook 整合", () => {
  beforeEach(() => {
    configQuery.mockReset();
  });

  it("透過 calculator.config 取得 rates.categories，使用指定快取、重掛載與重試選項", () => {
    configQuery.mockReturnValue({ data: { rates: { categories } } });
    expect(renderHookLabel(seaCategoryId)).toBe("<span>海快包裹(不包稅)</span>");
    expect(configQuery).toHaveBeenCalledWith(undefined, {
      staleTime: 60000,
      refetchOnMount: "always",
      retry: 1,
    });
    expect(renderHookLabel(machineryCategoryId)).toBe("<span>大型機械設備</span>");
  });

  it("重掛載取得新設定時顯示改名而非硬編碼 cat ID 標籤", () => {
    configQuery.mockReturnValue({ data: { rates: { categories } } });
    expect(renderHookLabel(seaCategoryId)).toBe("<span>海快包裹(不包稅)</span>");
    configQuery.mockReturnValue({ data: { rates: { categories: { [seaCategoryId]: { label: "新版海快品類" } } } } });
    expect(renderHookLabel(seaCategoryId)).toBe("<span>新版海快品類</span>");
  });

  it.each([
    { data: undefined, isLoading: true },
    { data: undefined, error: new Error("設定暫時無法取得") },
    { data: { rates: {} } },
  ])("載入中、查詢失敗或缺 categories 時仍可安全顯示備援 %#", queryResult => {
    configQuery.mockReturnValue(queryResult);
    expect(renderHookLabel(seaCategoryId)).toBe("<span>類別名稱待同步</span>");
    expect(renderHookLabel("special_equipment")).toBe("<span>特殊設備（機械類）</span>");
    expect(renderHookLabel(null)).toBe("<span>未設定</span>");
    expect(renderHookLabel("海快包裹(不包稅)")).toBe("<span>海快包裹(不包稅)</span>");
  });

  it("PackagesContent 的既有分箱顯示使用 hook，不再匯入固定字典解析函式", () => {
    expect(packagesSource).toContain('import { useBillingCategoryLabel } from "@/hooks/useBillingCategoryLabel"');
    expect(packagesSource).toMatch(/function PackagesContent\(\)\s*\{\s*const \{ t \} = useLanguage\(\);\s*const billingCategoryLabel = useBillingCategoryLabel\(\);/);
    expect(packagesSource.match(/billingCategoryLabel\(box\.type\)/g)).toHaveLength(2);
    expect(packagesSource).not.toMatch(/import\s*\{[^}]*\bbillingCategoryLabel\b[^}]*\}\s*from\s*["']@\/lib\/statusMaps["']/);
  });

  it("CreateShipmentWizard 的既有費用預覽使用 hook，保留原本呼叫形式", () => {
    expect(shipmentsSource).toContain('import { useBillingCategoryLabel } from "@/hooks/useBillingCategoryLabel"');
    const wizardSource = shipmentsSource.slice(shipmentsSource.indexOf("export function CreateShipmentWizard"));
    expect(wizardSource).toMatch(/const \{ t \} = useLanguage\(\);\s*const billingCategoryLabel = useBillingCategoryLabel\(\);/);
    expect(wizardSource).toContain("billingCategoryLabel(pkg.type)");
    expect(shipmentsSource).not.toMatch(/import\s*\{[^}]*\bbillingCategoryLabel\b[^}]*\}\s*from\s*["']@\/lib\/statusMaps["']/);
  });
});
