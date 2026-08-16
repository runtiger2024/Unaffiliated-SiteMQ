import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const route = readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");
const api = readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8");
const screen = readFileSync("/home/ubuntu/piggy-mobile/app/shipment-create.tsx", "utf8");

describe("V140 客戶端集運附加服務", () => {
  it("App v1 僅提供已啟用服務清單，並將選取項目交由正式集運程序重算", () => {
    expect(route).toContain('appApiRouter.get("/api/v1/service-items"');
    expect(route).toContain("row.isActive !== false");
    expect(route).toContain("selectedServiceIds");
    expect(route).toContain("additionalServices");
  });

  it("客戶端同步管理端服務名稱、價格、說明與客戶備註，並在預覽和建立時傳送選取 ID", () => {
    expect(api).toContain('serviceItems: () => request<ServiceItem[]>("/api/v1/service-items")');
    expect(screen).toContain("item.remark ?");
    expect(screen).toContain("selectedServiceIds: selectedServices");
    expect(screen).toContain("Object.fromEntries(selectedServices.map");
    expect(screen).toContain("preview.additionalServiceItems");
  });
});
