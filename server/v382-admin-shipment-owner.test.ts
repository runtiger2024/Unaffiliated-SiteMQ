import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { toAdminShipmentOwner } from "./services/adminShipmentOwner";

const read = (path: string) => readFileSync(path, "utf8");

describe("V382 管理端集運單下單會員辨識", () => {
  it("以會員帳戶而非收件人資料建立穩定的管理端識別欄位", () => {
    expect(toAdminShipmentOwner({
      userId: 38,
      memberNo: " RP0000038 ",
      name: "王小明",
      email: "member@example.com",
    })).toMatchObject({
      orderOwner: {
        userId: 38,
        memberNo: "RP0000038",
        name: "王小明",
        email: "member@example.com",
      },
      memberNo: "RP0000038",
      userMemberNo: "RP0000038",
      userName: "王小明",
      userEmail: "member@example.com",
    });
  });

  it("兼容既有 user* 欄位別名，缺少會員資料時不以收件人冒充下單人", () => {
    expect(toAdminShipmentOwner({
      userId: 9,
      userMemberNo: "RP0000009",
      userName: "陳小華",
      userEmail: "customer@example.com",
    })).toMatchObject({
      memberNo: "RP0000009",
      userName: "陳小華",
      userEmail: "customer@example.com",
    });
    expect(toAdminShipmentOwner({ userId: 0 })).toMatchObject({
      orderOwner: { userId: null, memberNo: null, name: null, email: null },
    });
  });

  it("單筆與批次管理詳情都回傳會員編號、姓名與 Email", () => {
    const router = read("/home/ubuntu/piggy-code-review/server/routers/admin/shipments.ts");
    expect(router).toContain('import { toAdminShipmentOwner } from "../../services/adminShipmentOwner"');
    expect(router).toContain("getUserById(shipment.userId)");
    expect(router).toContain("getUsersByIds(Array.from(new Set(shipmentsData.map((shipment) => shipment.userId))))");
    expect((router.match(/toAdminShipmentOwner\(/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("網頁與 Android 管理端將下單會員與收件人資訊分區呈現", () => {
    const web = read("/home/ubuntu/piggy-code-review/client/src/pages/admin/AdminShipments.tsx");
    const android = read("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx");
    const androidOwner = read("/home/ubuntu/piggy-admin-mobile/src/admin/shipmentOwner.ts");

    expect(web).toContain("下單會員");
    expect(web).toContain("會員編號：");
    expect(web).toContain("會員 Email：");
    expect(web).toContain("收件人資訊");
    expect(android).toContain('import { normalizeShipmentOwner } from "@/src/admin/shipmentOwner"');
    expect(android).toContain("下單會員");
    expect(android).toContain("會員編號：{detail.memberNo");
    expect(android).toContain("會員 Email：{detail.userEmail");
    expect(android).toContain("收件、付款憑證與包裹");
    expect(androidOwner).toContain("userMemberNo");
    expect(androidOwner).toContain("下單會員");
  });
});
