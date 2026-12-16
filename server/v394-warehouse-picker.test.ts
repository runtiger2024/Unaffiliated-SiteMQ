import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WarehousePicker } from "../client/src/components/WarehousePicker";
import type { PublicWarehouse } from "../shared/warehouse";

vi.mock("../client/src/components/UiText", () => ({ UiText: ({ fallback }: { fallback: React.ReactNode }) => React.createElement(React.Fragment, null, fallback) }));

const warehouse = { id: 2, code: "QA", name: "收貨倉測試", recipient: "小跑豬", phone: "測試電話", postalCode: "510000", address: "測試地址", isActive: true, isDefault: true, revision: 1 } as PublicWarehouse;
const render = (props: React.ComponentProps<typeof WarehousePicker>) => renderToStaticMarkup(React.createElement(WarehousePicker, props));
describe("V394 warehouse customer selection", () => {
  it("shows selected warehouse address and member identification", () => {
    const html = render({ warehouses: [warehouse], value: 2, onChange: () => {}, memberNo: "RPTEST" });
    for (const text of ["收貨倉測試", "測試地址", "RPTEST", "510000"]) expect(html).toContain(text);
    expect(html).not.toContain("migration");
  });
  it("does not guess a warehouse when no selection is present", () => {
    const html = render({ warehouses: [warehouse], value: null, onChange: () => {} });
    expect(html).not.toContain("測試地址");
    expect(html).toContain("請選擇收貨倉庫");
  });
  it("empty data cannot claim to provide an active warehouse", () => {
    const html = render({ warehouses: [], value: null, onChange: () => {} });
    expect(html).toContain("目前沒有可使用");
    expect(html).toContain("disabled");
  });
  it("network failure shows service copy rather than an invented address", () => {
    const html = render({ warehouses: [], value: null, error: true, onChange: () => {} });
    expect(html).toContain("暫時無法讀取");
    expect(html).not.toContain("資料庫");
    expect(html).not.toContain("目前沒有可使用");
  });
});
