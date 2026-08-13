import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf-8");

describe("V75：集運單費用預覽透明度", () => {
  it("逐件明細顯示物流編號、商品、分箱、尺寸、重量、計費方式與費率", () => {
    expect(source).toContain("逐件包裹運費明細");
    expect(source).toContain("物流編號：{pkg.trackingNumber}");
    expect(source).toContain("第{pkg.boxIndex}箱");
    expect(source).toContain("尺寸：");
    expect(source).toContain("重量：");
    expect(source).toContain("計費方式：");
    expect(source).toContain("費率 NT${pkg.appliedRate}");
  });

  it("費用預覽提供附加費、低消與超長超重的計費說明", () => {
    expect(source).toContain("包裹運費小計");
    expect(source).toContain("計費說明");
    expect(source).toContain("超重（單箱 ≥100kg）或超長（單邊 ≥300cm）");
    expect(source).toContain("單筆低消");
  });
});
