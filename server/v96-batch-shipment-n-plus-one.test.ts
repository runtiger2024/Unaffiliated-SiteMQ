import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(
  resolve(__dirname, "../server/routers/admin/shipments.ts"),
  "utf-8",
);

describe("V96：集運單批量狀態更新 N+1 防護", () => {
  it("在批量審核前批次載入集運單，保留逐筆審核與通知副作用", () => {
    const batchApproveStart = source.indexOf("batchApprove: adminProcedure");
    const batchApproveEnd = source.indexOf("batchUpdateStatus: adminProcedure");
    const batchApproveSource = source.slice(batchApproveStart, batchApproveEnd);

    expect(batchApproveSource).toContain("const shipments = await getShipmentsByIds(input.ids)");
    expect(batchApproveSource).toContain("const shipmentsById = new Map");
    expect(batchApproveSource).toContain("const shipment = shipmentsById.get(id)");
    expect(batchApproveSource).not.toContain("await getShipmentById(id)");
    expect(batchApproveSource).toContain("await createNotification({");
    expect(batchApproveSource).toContain("autoIssueShipmentInvoice({");
  });

  it("在逐筆處理前批次載入集運單與會員，並透過 Map 取用", () => {
    const batchUpdateStart = source.indexOf("batchUpdateStatus: adminProcedure");
    const batchUpdateEnd = source.indexOf("sendOverdueReminders: adminProcedure");
    const batchUpdateSource = source.slice(batchUpdateStart, batchUpdateEnd);

    expect(batchUpdateSource).toContain("const shipments = await getShipmentsByIds(input.ids)");
    expect(batchUpdateSource).toContain("const shipmentsById = new Map");
    expect(batchUpdateSource).toContain("const users = await getUsersByIds");
    expect(batchUpdateSource).toContain("const usersById = new Map");
    expect(batchUpdateSource).toContain("const shipment = shipmentsById.get(id)");
    expect(batchUpdateSource).toContain("const userRecord = usersById.get(shipment.userId)");
    expect(batchUpdateSource).not.toContain("await getShipmentById(id)");
    expect(batchUpdateSource).not.toContain("await getUserById(shipment.userId)");
  });
});
