import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const createScreen = readFileSync("/home/ubuntu/piggy-mobile/app/shipment-create.tsx", "utf8");
const packagesScreen = readFileSync("/home/ubuntu/piggy-mobile/app/packages.tsx", "utf8");

describe("V144 客戶端集運費用與選取回饋", () => {
  it("費用預覽使用中文項目、計算說明、包裹計價依據與中文附加費，而非直接呈現後端欄位", () => {
    expect(createScreen).toContain("feeLabels");
    expect(createScreen).toContain("包裹計價依據");
    expect(createScreen).toContain("最低收費補差額");
    expect(createScreen).toContain("zhFeeText");
    expect(createScreen).toContain("本次集運預估合計");
  });

  it("可集運包裹的勾選框同步已選狀態，並以突出主要行動引導合併申請", () => {
    expect(createScreen).toContain("accessibilityRole=\"checkbox\"");
    expect(createScreen).toContain("checked && styles.choiceMarkerChecked");
    expect(createScreen).toContain("已選取，會納入本次集運計算");
    expect(packagesScreen).toContain("mergeAction");
    expect(packagesScreen).toContain("合併包裹並申請集運");
  });
});
