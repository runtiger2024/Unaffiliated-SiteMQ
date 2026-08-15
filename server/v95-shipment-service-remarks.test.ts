import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const shipmentsSource = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf-8");

describe("V95：集運精靈附加服務備註顯示", () => {
  it("從後端服務項目動態讀取備註欄位", () => {
    expect(shipmentsSource).toContain("trpc.shipments.listServiceItems.useQuery()");
    expect(shipmentsSource).toContain("remark: item.remark || undefined");
  });

  it("在每個附加服務選項下方醒目顯示管理端設定的備註", () => {
    expect(shipmentsSource).toContain("{svc.remark && (");
    expect(shipmentsSource).toContain("bg-amber-50 border border-amber-200");
    expect(shipmentsSource).toContain("{svc.remark}");
  });

  it("選取服務後在付款確認摘要中仍保留重要備註", () => {
    const summaryStart = shipmentsSource.indexOf("已選附加服務");
    expect(summaryStart).toBeGreaterThan(0);
    expect(shipmentsSource.slice(summaryStart)).toContain("{svc.remark}");
  });
});
