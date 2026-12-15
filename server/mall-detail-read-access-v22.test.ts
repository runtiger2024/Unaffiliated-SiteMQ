import { describe, expect, it } from "vitest";
import { mallDetailReadAccess } from "../client/src/pages/admin/v394/detailReadAccess";

describe("商城明細非必要查詢按原權限分流", () => {
  const warehouse = { id: 4, role: "user", isActive: true };
  const admin = { id: 1, role: "admin", isActive: true };
  it("倉庫履約職務不查完整會員或退款", () => {
    expect(mallDetailReadAccess(warehouse, ["mall_orders", "shipments", "warehouse_scope:1"], 4, true)).toEqual({ member: false, refund: false });
  });
  it("獨立會員職務可讀會員，不取得完整財務退款", () => {
    expect(mallDetailReadAccess(warehouse, ["users", "mall_orders"], 4, true)).toEqual({ member: true, refund: false });
  });
  it("super_admin grant不取代原退款服務要求的role=admin", () => {
    expect(mallDetailReadAccess(warehouse, ["super_admin"], 4, true)).toEqual({ member: true, refund: false });
  });
  it("有效完整管理員仍可走原兩個查詢", () => {
    expect(mallDetailReadAccess(admin, [], 1, true)).toEqual({ member: true, refund: true });
  });
  it("讀取中或讀錯停止掛載，舊資料不沿用", () => {
    expect(mallDetailReadAccess(admin, ["super_admin"], 1, false)).toEqual({ member: false, refund: false });
  });
  it("切帳、缺資料、停用均不掛載", () => {
    for (const [actor, grants, id] of [[admin, ["super_admin"], 4], [null, [], 1], [admin, undefined, 1], [{ ...admin, isActive: false }, ["super_admin"], 1]] as const) {
      expect(mallDetailReadAccess(actor, grants, id, true)).toEqual({ member: false, refund: false });
    }
  });
});
