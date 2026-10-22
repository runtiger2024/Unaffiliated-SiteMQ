import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = "/home/ubuntu/piggy-admin-mobile";
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

describe("V98 管理端可操作化、中文與倉庫掃碼基線", () => {
  it("宣告官方相機插件及 Android CAMERA 權限", () => {
    const config = read("app.json");
    expect(config).toContain('"expo-camera"');
    expect(config).toContain('"android.permission.CAMERA"');
  });

  it("倉庫畫面支援條碼掃描、手動備援、分箱、歸戶與入庫照片", () => {
    const screen = read("app/admin/warehouse.tsx");
    expect(screen).toContain("CameraView");
    expect(screen).toContain("onBarcodeScanned");
    expect(screen).toContain("warehouseUploadPhoto");
    expect(screen).toContain("新增分箱");
    expect(screen).toContain("確認入庫並通知會員");
    expect(screen).toContain("一般入庫（已入庫包裹會被後端拒絕）");
  });

  it("會員與集運管理包含資料編輯、明細及受控取消／退回原因流程", () => {
    const users = read("app/admin/users.tsx");
    const shipments = read("app/admin/shipments.tsx");
    expect(users).toContain("儲存並啟用");
    expect(users).toContain("停用帳號");
    expect(shipments).toContain("集運單詳細作業");
    expect(shipments).toContain("取消或退回原因（必填）");
    expect(shipments).toContain("returnShipment");
    expect(shipments).toContain("取消並釋放包裹");
  });

  it("管理端以共用中文狀態、財務與活動日誌對照呈現權威代碼", () => {
    const labels = read("src/admin/labels.ts");
    const finance = read("app/admin/finance.tsx");
    const logs = read("app/admin/activity-logs.tsx");
    expect(labels).toContain('import { shipmentStatusText } from "./shipmentLifecycle"');
    expect(labels).toContain("...shipmentStatusText");
    expect(labels).toContain('WAREHOUSE_SCAN_IN: "倉庫掃碼入庫"');
    expect(finance).toContain("zhFinanceKey");
    expect(logs).toContain("zhAction");
  });
});
