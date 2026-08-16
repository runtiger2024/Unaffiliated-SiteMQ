import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { detectRemoteArea } from "../shared/remoteAreaDetector";
import { DEFAULT_REMOTE_ZIPCODES } from "../shared/remoteAreaData";

const calculator = readFileSync("/home/ubuntu/piggy-mobile/app/calculator.tsx", "utf8");
const shipmentCreate = readFileSync("/home/ubuntu/piggy-mobile/app/shipment-create.tsx", "utf8");
const remoteConfig = {
  zones: Object.entries(DEFAULT_REMOTE_ZIPCODES).map(([id, data]) => ({
    id,
    label: data.label,
    level: data.level,
    fee: data.fee,
    zipCodes: data.zipCodes,
  })),
};

describe("V145 正式計價公式與偏遠地區流程", () => {
  it("試算與集運頁揭露正式材積公式、重量／材積費比較、低消與整筆超長超重規則", () => {
    expect(calculator).toContain("長(cm)×寬(cm)×高(cm)÷");
    expect(calculator).toContain("重量費與材積費取較高者");
    expect(calculator).toContain("超長與超重費各僅收取一次");
    expect(calculator).toContain("deliveryLocationRate: remote?.isRemote");
    expect(shipmentCreate).toContain("逐箱包裹計價公式");
    expect(shipmentCreate).toContain("整筆訂單各僅收取一次");
    expect(shipmentCreate).toContain("setTimeout(() => { void resolveRemoteArea(address); }, 450)");
  });

  it("正式偏遠地區判別可辨識花蓮壽豐、澎湖馬公與蘭嶼，並回傳偏遠費率", () => {
    for (const address of ["花蓮縣壽豐鄉志學村", "澎湖縣馬公市中華路", "台東縣蘭嶼鄉紅頭村"]) {
      const result = detectRemoteArea(address, remoteConfig);
      expect(result.isRemote).toBe(true);
      expect(Number(result.fee)).toBeGreaterThan(0);
      expect(result.matchMethod).not.toBe("none");
    }
  });
});
