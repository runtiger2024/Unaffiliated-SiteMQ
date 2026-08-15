import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const legacyDbSource = readFileSync(resolve(__dirname, "./db.ts"), "utf-8");
const scopedDbSource = readFileSync(resolve(__dirname, "./db/packages.ts"), "utf-8");
const customerRouterSource = readFileSync(resolve(__dirname, "./routers/packages.ts"), "utf-8");
const adminRouterSource = readFileSync(resolve(__dirname, "./routers/admin/packages.ts"), "utf-8");
const adminPageSource = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"), "utf-8");

describe("V95：無主包裹認領審核可靠性", () => {
  it("兩個資料庫模組皆以條件式更新回傳實際認領結果，避免競態請求誤報成功", () => {
    for (const source of [legacyDbSource, scopedDbSource]) {
      const claimFunction = source.match(/export async function claimPackage[\s\S]*?\n}/)?.[0] ?? "";
      expect(claimFunction).toContain(".returning({ id: packages.id })");
      expect(claimFunction).toContain("return claimed.length === 1");
      expect(claimFunction).toContain('status: "PENDING_INFO"');
      expect(claimFunction).toContain('claimReviewStatus: "pending_info"');
    }
  });

  it("客戶端認領 procedure 在未取得所有權時回傳衝突，不發送成功通知", () => {
    expect(customerRouterSource).toContain("const claimed = await claimPackage(input.packageId, ctx.user.id)");
    expect(customerRouterSource).toContain('code: "CONFLICT"');
    expect(customerRouterSource).toContain("此包裹剛被其他會員認領");
  });

  it("客戶重新提交認領資訊時會清除上次駁回原因並重新進入待審核狀態", () => {
    const submitInfo = customerRouterSource.match(/submitClaimInfo:[\s\S]*?return \{ success: true \}/)?.[0] ?? "";
    expect(submitInfo).toContain('status: "PENDING_REVIEW"');
    expect(submitInfo).toContain('claimReviewStatus: "pending_review"');
    expect(submitInfo).toContain("exceptionNote: null");
  });

  it("管理端駁回必須提供原因，且前端不允許對待補資訊包裹開啟審核", () => {
    expect(adminRouterSource).toContain(".superRefine");
    expect(adminRouterSource).toContain("駁回時必須填寫要求客戶補充的原因");
    expect(adminPageSource).toContain('pkg.status === "PENDING_REVIEW"');
    expect(adminPageSource).toContain("客戶尚未補充商品資訊，暫不可審核");
    expect(adminPageSource).toContain("disabled={reviewClaimMutation.isPending || !reviewNote.trim()}");
  });
});
