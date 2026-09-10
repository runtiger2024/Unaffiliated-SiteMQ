import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V170 原生集運單詳情契約", () => {
  it("集運詳情 bridge 重用既有 user-bound shipments.getById 與 NOT_FOUND 邊界", () => {
    const api = read("server/appApiRoute.ts");
    const router = read("server/routers/shipments.ts");
    expect(api).toContain('appApiRouter.get("/api/v1/shipments/:id"');
    expect(api).toContain("await caller.getById({ id })");
    expect(router).toContain("shipment.userId !== ctx.user.id");
  });
  it("客戶端可從列表進入詳情並顯示收件、偏遠地區、包裹、服務與費用拆解", () => {
    const list = read("../piggy-mobile-full/app/shipments.tsx");
    const detail = read("../piggy-mobile-full/app/shipment-detail.tsx");
    const client = read("../piggy-mobile-full/src/api/client.ts");
    expect(list).toContain('pathname: "/shipment-detail"');
    expect(detail).toContain("收件與配送資訊");
    expect(detail).toContain("計費與費用明細");
    expect(detail).toContain("包裹明細");
    expect(detail).toContain("加值服務");
    expect(client).toContain("shipmentDetail: (id: number)");
  });
});
