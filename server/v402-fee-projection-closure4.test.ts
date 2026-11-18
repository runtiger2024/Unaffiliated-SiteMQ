import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Shipment } from "../drizzle/schema";
import { customerFeeSummary } from "../shared/customerFeeSummary";
import { customerFeeSummary as appCustomerFeeSummary } from "../../piggy-mobile-full/src/calculator/customerFeeSummary";
import { customerFeeDocumentHtml, shipmentFeeDocument } from "../shared/customerFeeDocument";
import { publicShipmentRow } from "./services/publicShipmentProjection";
import { FeeSummary, feeSummaryForShipment, wsFeeHtml } from "../client/src/lib/v402WS/components";

const project = (packages: unknown, extra = {}) => customerFeeSummary({
  phase: "recorded", total: "456.25", paymentSurcharge: "5.00", pointsDiscount: "2.00",
  breakdown: { subtotal: "453.25", finalPayable: "999.00", totalCost: "888.00", packages }, ...extra,
});
const details = (summary: ReturnType<typeof project>) => summary.rows.filter(row => row.id.startsWith("package-"));
const exportedAt = "2026-11-18T00:00:00Z";

describe("closure4 true saved customer fee projection", () => {
  it("keeps saved Chinese method and raw fee through public DTO, actual web component and documents without double charging", () => {
    const breakdownJson = { subtotal: "453.25", finalPayable: "999.00", totalCost: "888.00", packages: [
      { calcMethod: "海運材積（原始快照）", rawFee: "101.25", finalFee: "202.50", note: "PRIVATE_NOTE", source: "PRIVATE_SOURCE", internalNotes: "PRIVATE_INTERNAL" },
    ] };
    const row = { id: 31, userId: 7, shipmentNo: "LOCAL-31", status: "PENDING_PAYMENT", totalCost: "451.25", paymentSurcharge: "5.00", pointsDiscount: "2.00", breakdownJson } as unknown as Shipment;
    const before = JSON.stringify(row), dto = publicShipmentRow(row);
    const summary = feeSummaryForShipment(dto, false);
    expect(summary).toBe(dto.customerFeeSummary);
    expect(summary).toMatchObject({ total: 456.25, reconciliation: "matched" });
    expect(summary.rows.map(row => row.id)).toEqual(["base", "package-0", "handling", "points"]);
    expect(details(summary)).toEqual([expect.objectContaining({ amount: 101.25, includedInTotal: true, label: "包裹 1・海運材積（原始快照）（已含基本運費）" })]);
    expect(summary.rows.filter(row => row.kind === "handling")).toHaveLength(1);
    const documents = [renderToStaticMarkup(createElement(FeeSummary, { summary })), wsFeeHtml(summary, dto.customerFeeDocument, exportedAt), customerFeeDocumentHtml(summary, shipmentFeeDocument("LOCAL-31"), exportedAt)];
    for (const document of documents) {
      for (const value of ["海運材積（原始快照）", "101.25", "456.25", "已含基本運費", "已收取手續費", "已保存折抵"]) expect(document).toContain(value);
      for (const value of ["999", "888", "202.5", "PRIVATE_NOTE", "PRIVATE_SOURCE", "PRIVATE_INTERNAL"]) expect(document).not.toContain(value);
      expect(document.match(/已收取手續費/g)).toHaveLength(1);
    }
    expect(JSON.stringify(row)).toBe(before);
  });

  it.each([
    [{ rawFee: 0, finalFee: 55.25 }, 0],
    [{ rawFee: "0.00", finalFee: "55.25" }, 0],
    [{ finalFee: "55.25" }, 55.25],
    [{ rawFee: null, finalFee: "55.25" }, 55.25],
    [{ rawFee: "invalid", finalFee: "55.25" }, null],
    [{ rawFee: "1.001", finalFee: "55.25" }, null],
    [{ rawFee: "", finalFee: "55.25" }, null],
    [{ rawFee: false, finalFee: "55.25" }, null],
    [{ rawFee: Number.POSITIVE_INFINITY, finalFee: 55.25 }, null],
    [{ rawFee: Number.NaN, finalFee: 55.25 }, null],
    [{ rawFee: {}, finalFee: 55.25 }, null],
    [{}, null],
  ])("preserves rawFee nullish precedence, explicit zero and illegal supplied values %j", (fields, amount) => {
    const summary = project([{ calcMethod: "重量計費", ...fields }]);
    expect(details(summary)).toEqual([expect.objectContaining({ amount, label: expect.stringContaining("重量計費") })]);
    expect(summary).toMatchObject({ total: 456.25, reconciliation: "matched" });
    const html = renderToStaticMarkup(createElement(FeeSummary, { summary }));
    expect(html).toContain(amount === null ? "待確認" : `NT$ ${amount}`);
    if (amount !== 55.25) expect(html).not.toContain("55.25");
    expect(appCustomerFeeSummary({ phase: "recorded", total: "456.25", breakdown: { subtotal: "453.25", finalPayable: "999.00", totalCost: "888.00", packages: [{ calcMethod: "重量計費", ...fields }] }, paymentSurcharge: "5.00", pointsDiscount: "2.00" })).toEqual(summary);
  });

  it.each(["cat_private", "internal_rate_v7", "內部人員備註", "伺服器版本", "來源倉庫", "重量 internal rate", "材積 source metadata", "重量計費 cat_private", "内部人员备注", "服务器版本"])("does not expose internal calculation metadata %s", calcMethod => {
    const summary = project([{ calcMethod, rawFee: "1.25", note: "PRIVATE_NOTE", source: "PRIVATE_SOURCE", internalNotes: "PRIVATE_INTERNAL" }]);
    expect(details(summary)[0].label).toContain("計費方式待確認");
    expect(JSON.stringify(summary)).not.toContain(calcMethod);
    expect(JSON.stringify(summary)).not.toContain("PRIVATE");
    expect(appCustomerFeeSummary({ phase: "recorded", total: 1.25, breakdown: { subtotal: 1.25, packages: [{ calcMethod, rawFee: "1.25" }] } }).rows[1].label).toBe(details(summary)[0].label);
  });

  it.each(["packing_required", "unavailable"] as const)("keeps %s failclosed even with package fees", phase => {
    const summary = project([{ calcMethod: "重量計費", rawFee: 100 }], { phase });
    expect(summary).toMatchObject({ total: null, rows: [], reconciliation: "incomplete" });
  });

  it.each([undefined, null, {}, [null, "PRIVATE", 1, []]])("ignores malformed collections and package rows %j", packages => {
    expect(details(project(packages))).toEqual([]);
  });

  it("keeps multiple explanatory details out of reconciliation and preserves an authoritative mismatch", () => {
    const packages = [{ calcMethod: "材積計費", rawFee: "101.25" }, { calcMethod: "重量計費", rawFee: 0 }];
    expect(details(project(packages)).map(row => row.amount)).toEqual([101.25, 0]);
    expect(project(packages)).toMatchObject({ total: 456.25, reconciliation: "matched" });
    expect(project(packages, { total: "999.00" })).toMatchObject({ total: 999, reconciliation: "mismatch" });
    expect(project(packages, { total: null })).toMatchObject({ total: null, reconciliation: "incomplete" });
  });

  it("does not mutate frozen historical records or consult current rate and source metadata", () => {
    const item = Object.freeze({ calcMethod: "海運材積（原始快照）", rawFee: "101.25", finalFee: "202.50", source: "PRIVATE_SOURCE", note: "PRIVATE_NOTE" });
    const breakdown = Object.freeze({ subtotal: "453.25", packages: Object.freeze([item]), get ratesSnapshot() { throw new Error("CURRENT_RATE_ACCESS_FORBIDDEN"); }, get pricingVersion() { throw new Error("VERSION_ACCESS_FORBIDDEN"); } });
    const summary = customerFeeSummary({ phase: "recorded", total: "456.25", breakdown, paymentSurcharge: "5.00", pointsDiscount: "2.00" });
    expect(details(summary)[0].amount).toBe(101.25);
    expect(summary).toMatchObject({ total: 456.25, reconciliation: "matched" });
    expect(item.rawFee).toBe("101.25"); expect(item.finalFee).toBe("202.50");
  });
});
