/** V58：用戶查找、全站 LINE 入口與多分箱建立回歸測試。 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { buildMemberWarehouseCard, sameWarehouseCard, serializeSelectedFields, shareFields } from "../shared/memberWarehouseShare";
import type { PublicWarehouse } from "../shared/warehouse";

const packagesRouterSrc = readFileSync(resolve(__dirname, "routers/admin/packages.ts"), "utf-8");
const dbSrc = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
const homeSrc = readFileSync(resolve(__dirname, "../client/src/pages/Home.tsx"), "utf-8");
const appSrc = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf-8");
const adminPackagesSrc = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"), "utf-8");
const lineFloatingSrc = readFileSync(resolve(__dirname, "../client/src/components/LineFloatingButton.tsx"), "utf-8");
const warehouseShareSrc = readFileSync(resolve(__dirname, "../client/src/components/MemberWarehouseShareCard.tsx"), "utf-8");

describe("V58：管理端用戶查找", () => {
  it("DB helper 支援以會員編號或姓名搜尋用戶", () => {
    expect(dbSrc).toContain("export async function searchUserByKeyword");
    expect(dbSrc).toContain("users.memberNo");
    expect(dbSrc).toContain("users.name");
  });

  it("管理端包裹 router 提供 searchUsers procedure 並透過 listUsers 搜尋", () => {
    expect(packagesRouterSrc).toContain("searchUsers:");
    expect(packagesRouterSrc).toContain("listUsers({ page: 1, limit: 10, search: input.keyword })");
  });

  it("包裹建立表單支援會員搜尋與候選清單", () => {
    expect(adminPackagesSrc).toContain("memberNoSuggestions");
    expect(adminPackagesSrc).toContain("showSuggestions");
  });
});

describe("V58：倉庫資訊與 LINE 浮動按鈕", () => {
  it("首頁使用動態設定顯示倉庫收件資訊", () => {
    expect(homeSrc).toContain("useAuth");
    expect(homeSrc).toContain("小跑豬");
    // 原 L35 config?.warehouseInfo：首頁已將動態倉庫展示委派給真分享卡，
    // 逐鏈驗證掛載、warehouses.list 讀取與欄位呈現，並加強本人／資料新鮮度保護。
    expect(homeSrc).toContain('import { MemberWarehouseShareCard } from "@/components/MemberWarehouseShareCard"');
    expect(homeSrc).toContain('<MemberWarehouseShareCard memberNo={user?.memberNo} memberReady={isAuthenticated && user?.id === homeScope.accountId} />');
    expect(warehouseShareSrc).toContain("validWarehouses(await utils.client.warehouses.list.query())");
    expect(warehouseShareSrc).toContain("const ownMember = memberReady && user?.id === read.scope.accountId && user?.memberNo === memberNo ? user.memberNo : null");
    expect(warehouseShareSrc).toContain("const card = buildMemberWarehouseCard({ memberNo: ownMember, warehouse })");
    expect(warehouseShareSrc).toContain("{labels[field]}：{card.values[field]");
    expect(warehouseShareSrc).toContain("const usable = read.hasConfirmedData && !read.failureKind && !read.pending && !!warehouse");
    expect(warehouseShareSrc).toContain("if (!current() || !usable || flight.current?.key === read.key");
    expect(warehouseShareSrc).toContain("const [freshRows, me] = await Promise.all([utils.client.warehouses.list.query(), utils.client.auth.me.query(),])");
    expect(warehouseShareSrc).toContain("if (me?.id !== read.scope.accountId || !sameWarehouseCard(card, fresh))");
    expect(warehouseShareSrc).toContain("setChoice({ key: read.key, id: fresh.warehouseId, explicit: true })");

    // 僅 synthetic 公開欄位資料；執行真純函式，無 DB、provider 或真地址／電話。
    const warehouse: PublicWarehouse = {
      id: 58, code: "TEST_V58", name: "合成測試倉庫",
      recipient: "合成收件人", phone: "TEST-PHONE-V58", postalCode: "TEST-POSTAL",
      address: "SYNTHETIC-ADDRESS-V58", isDefault: true,
    };
    const card = buildMemberWarehouseCard({ memberNo: "RPTEST58", warehouse });
    expect(card.canExport).toBe(true);
    expect(card.values).toEqual({
      memberNo: "RPTEST58", recipient: "小跑豬+RPTEST58",
      phone: warehouse.phone, postalCode: warehouse.postalCode, address: warehouse.address,
    });
    expect(serializeSelectedFields(card, shareFields)).toBe([
      "會員編號：RPTEST58", "收件人：小跑豬+RPTEST58",
      "電話：TEST-PHONE-V58", "郵遞區號：TEST-POSTAL", "地址：SYNTHETIC-ADDRESS-V58",
    ].join("\n"));
    expect(serializeSelectedFields(card, ["address"])).toBe("地址：SYNTHETIC-ADDRESS-V58");
    const visitor = buildMemberWarehouseCard({ memberNo: null, warehouse });
    expect(visitor.canExport).toBe(false);
    expect(visitor.values.memberNo).toBeNull();
    expect(visitor.values.recipient).toBeNull();
    const removed = buildMemberWarehouseCard({ memberNo: "RPTEST58", warehouse: null });
    expect(removed.warehouseId).toBeNull();
    expect(removed.canExport).toBe(false);
    expect(removed.values.address).toBeNull();
    expect(sameWarehouseCard(card, buildMemberWarehouseCard({ memberNo: "RPTEST58", warehouse: { ...warehouse } }))).toBe(true);
    expect(sameWarehouseCard(card, buildMemberWarehouseCard({ memberNo: "RPTEST58", warehouse: { ...warehouse, recipient: "小跑豬+[您的姓名]" } }))).toBe(true);
    for (const change of [{ id: 59 }, { name: "另一合成倉庫" }, { phone: "TEST-PHONE-CHANGED" }, { postalCode: "TEST-POSTAL-CHANGED" }, { address: "SYNTHETIC-ADDRESS-CHANGED" }]) {
      expect(sameWarehouseCard(card, buildMemberWarehouseCard({ memberNo: "RPTEST58", warehouse: { ...warehouse, ...change } }))).toBe(false);
    }
    expect(sameWarehouseCard(card, buildMemberWarehouseCard({ memberNo: "RPTEST59", warehouse }))).toBe(false);
    for (const memberNo of ["", "RPTEST58\n"]) {
      expect(buildMemberWarehouseCard({ memberNo, warehouse }).canExport).toBe(false);
    }
  });

  it("LINE 浮動按鈕使用指定官方帳號網址並全站掛載", () => {
    expect(lineFloatingSrc).toContain('const LINE_OFFICIAL_URL = "https://lin.ee/Z7Tv87f"');
    expect(appSrc).toContain("LineFloatingButton");
    expect(lineFloatingSrc).toContain('rel="noopener noreferrer"');
  });
});

describe("V58：多分箱建立與管理", () => {
  it("包裹建立 procedure 接受 boxes 陣列並提供分箱 CRUD router", () => {
    expect(packagesRouterSrc).toContain(".input(adminIntakeInput)");
    const service = readFileSync(resolve(__dirname, "services/pkg-intake-1203.ts"), "utf-8");
    expect(service).toContain("boxes: z.array(intakeBoxSchema).max(200).optional()");
    expect(packagesRouterSrc).toContain("boxes: router");
    expect(packagesRouterSrc).toContain("create:");
    expect(packagesRouterSrc).toContain("list:");
  });

  it("包裹建立表單使用 createBoxes 並送出每箱尺寸、重量與計費類別", () => {
    expect(adminPackagesSrc).toContain("createBoxes");
    expect(adminPackagesSrc).toContain("emptyBox");
    expect(adminPackagesSrc).toContain("boxes: activeCreateBoxes.flatMap(box => Array.from({ length: Number(box.qty) }");
    expect(adminPackagesSrc).toContain('weight: Number(box.weight), type: box.type || "general"');
    expect(adminPackagesSrc).toContain("await createMutation.mutateAsync(payload)");
  });
});
