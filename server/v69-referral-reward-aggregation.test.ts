import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const dbSource = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
const adminShipmentsSource = readFileSync(resolve(__dirname, "routers/admin/shipments.ts"), "utf-8");

describe("V69：推薦集運獎勵的月度點數聚合", () => {
  it("資料庫 helper 以篩選條件與 SUM 聚合計算單一推薦關係的月度點數", () => {
    expect(dbSource).toContain("export async function getReferralShipmentRewardPointsTotal");
    expect(dbSource).toContain("SUM(CAST(${referralRewards.points} AS NUMERIC))");
    expect(dbSource).toContain('eq(referralRewards.rewardType, "shipment")');
    expect(dbSource).toContain("gte(referralRewards.createdAt, since)");
  });

  it("歷史聚合仍可查，但完成物流不得因舊開關重新發普通wallet推薦點", () => {
    expect(adminShipmentsSource).toContain("Legacy DELIVERED referral wallet grants are permanently disabled");
    expect(adminShipmentsSource).not.toContain("createReferralReward(");
    expect(adminShipmentsSource).not.toContain("getReferralShipmentRewardPointsTotal(");
    expect(adminShipmentsSource).not.toContain('listReferralRewards(referrer.id, "referrer")');
  });
});
