import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SeaExpressQuoteResult } from "../client/src/lib/seaExpressQuoteUi";
import { SeaExpressQuoteResults } from "../client/src/components/SeaExpressQuoteResults";

vi.mock("../client/src/components/RemoteDeliveryControls", () => ({ RemoteDeliveryNotice: () => <p>海快預估免責提示</p> }));

const rules = { volumeDivisor: 9000, caiVolumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, maxPackedWeight: 30, transferBoardThresholdCai: 10 };
const unit = { name: "最後出貨包", packedUnitId: "PSEA-1", length: 90, width: 90, height: 10, weight: 9.99, volumetricWeight: 9, chargeableWeight: 9.99, chargeableBasis: "actual_weight", ratePerKg: 55, freight: 777, deliveryFee: 100, total: 877, volumeCai: 9, rulesApplied: rules, transferBoardNotice: null };
const dto = (minimumCharge: number, applyMinimum = false) => ({ ...rules, mode: "sea_express", packingUnit: "final_packed_unit", allItemsData: [unit], finalTotal: 999, totalFreight: 777, minimumCharge, applyMinimum, finalFreight: 777, totalDeliveryFee: 100, remoteAreaRate: 0, totalVolumeCbm: 0.081, remoteFee: 0, ratePerKg: 55 }) as unknown as SeaExpressQuoteResult;
const render = (result: SeaExpressQuoteResult) => renderToStaticMarkup(<SeaExpressQuoteResults result={result} rules={rules as never} quoteId={99} isQuoteCurrent={() => true} />);

describe("PSEA read-only DTO minimum charge display", () => {
  it.each([{ amount: 640, label: "640", applied: false }, { amount: 1875.5, label: "1,875.5", applied: true }, { amount: 0, label: "0", applied: false }])("renders DTO minimum $amount without recalculating fees or mutating input", ({ amount, label, applied }) => {
    const result = dto(amount, applied);
    const before = JSON.stringify(result);
    const html = render(result);
    expect(html).toContain(`整筆低消 NT$${label}（${applied ? "已套用" : "未觸發"}）`);
    expect(html).not.toContain("整筆低消 NT$375");
    expect(html).toContain("本包運費 NT$777");
    expect(html).toContain("本包派送費 NT$100");
    expect(html).toContain("預估合計：NT$ 999");
    expect(html).toContain("匯出海快預估 PDF");
    expect(html).toContain("複製／分享明細");
    expect(html).toContain("LINE 分享");
    expect(JSON.stringify(result)).toBe(before);
  });

  it("shows attached minimum while incomplete measurements remain pending, never a zero quotation", () => {
    const result = { ...dto(812, true), allItemsData: [], finalTotal: null };
    const before = JSON.stringify(result);
    const html = render(result);
    expect(html).toContain("整筆低消 NT$812（待最後打包量測／客服覆核）");
    expect(html).toContain("預估合計：待確認");
    expect(html).toContain("未知費用不是零元");
    expect(html).not.toContain("預估合計：NT$ 0");
    expect(html).not.toContain("整筆低消 NT$812（已套用）");
    expect(JSON.stringify(result)).toBe(before);
  });
});
