/**
 * V57 無主包裹認領功能深度修復測試
 *
 * 涵蓋 8 個修復項目：
 * Bug1: reviewActionRef 應為 useRef（前端邏輯，此處以代碼靜態分析驗證）
 * Bug2: 待審核 tab 改用 listPendingReview（同時包含 PENDING_INFO + PENDING_REVIEW）
 * Bug3: listAllPackages 加入 billingCategory、claimReviewStatus 欄位
 * Bug4: 認領成功後引導補充資訊（前端邏輯，此處以代碼靜態分析驗證）
 * Bug5: PENDING_INFO 包裹卡片顯示 exceptionNote（前端邏輯，此處以代碼靜態分析驗證）
 * Bug6: getAdminBadgeCounts 加入 pendingReview 計數
 * Bug7: 計費類型 SelectItem 錯字修正（前端靜態分析）
 * Bug8: claimPackage 合併為一次 DB 寫入（直接設為 PENDING_INFO）
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fs from "fs";
import * as path from "path";

// ─── 讀取源碼供靜態分析 ───
const ROOT = path.resolve(__dirname, "..");

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf-8");
}

// ─── Bug1：reviewActionRef 應為 useRef ───
describe("Bug1: reviewActionRef 應使用 useRef", () => {
  it("AdminUnclaimed.tsx 應使用 useRef 而非普通物件宣告 reviewActionRef", () => {
    const src = readSrc("client/src/pages/admin/AdminUnclaimed.tsx");
    // 確認使用 useRef
    expect(src).toContain("useRef<\"approve\" | \"reject\">");
    // 確認不再使用普通物件 { current: "approve" }
    expect(src).not.toContain("reviewActionRef = { current:");
  });

  it("AdminUnclaimed.tsx 應 import useRef", () => {
    const src = readSrc("client/src/pages/admin/AdminUnclaimed.tsx");
    expect(src).toMatch(/import\s*\{[^}]*useRef[^}]*\}\s*from\s*["']react["']/);
  });
});

// ─── Bug2：待審核 tab 改用 listPendingReview ───
describe("Bug2: 待審核 tab 使用 listPendingReview（含 PENDING_INFO + PENDING_REVIEW）", () => {
  it("AdminUnclaimed.tsx 應使用 listPendingReview query 而非 list?status=PENDING_REVIEW", () => {
    const src = readSrc("client/src/pages/admin/AdminUnclaimed.tsx");
    expect(src).toContain("listPendingReview.useQuery()");
    // 不應再有只查 PENDING_REVIEW 的 list query
    expect(src).not.toContain('status: "PENDING_REVIEW"');
  });

  it("AdminUnclaimed.tsx 的 reviewItems 應直接使用 reviewData（陣列）而非 reviewData?.data", () => {
    const src = readSrc("client/src/pages/admin/AdminUnclaimed.tsx");
    expect(src).toContain("reviewData ?? []");
    expect(src).not.toContain("reviewData)?.data");
  });

  it("AdminUnclaimed.tsx 待審核 tab 應顯示 PENDING_INFO 的橘色標籤", () => {
    const src = readSrc("client/src/pages/admin/AdminUnclaimed.tsx");
    expect(src).toContain('pkg.status === "PENDING_INFO"');
    expect(src).toContain("等待客戶補充");
  });

  it("reviewClaimMutation onSuccess 應同時 invalidate listPendingReview", () => {
    const src = readSrc("client/src/pages/admin/AdminUnclaimed.tsx");
    expect(src).toContain("utils.admin.packages.listPendingReview.invalidate()");
  });
});

// ─── Bug3：listAllPackages 加入 billingCategory、claimReviewStatus ───
describe("Bug3: listAllPackages 包含 billingCategory 和 claimReviewStatus 欄位", () => {
  it("server/db/packages.ts listAllPackages select 應包含 billingCategory", () => {
    const src = readSrc("server/db/packages.ts");
    // 確認 select 中有 billingCategory
    expect(src).toContain("billingCategory: packages.billingCategory");
  });

  it("server/db/packages.ts listAllPackages select 應包含 claimReviewStatus", () => {
    const src = readSrc("server/db/packages.ts");
    expect(src).toContain("claimReviewStatus: packages.claimReviewStatus");
  });
});

// ─── Bug4：認領成功後引導補充資訊 ───
describe("Bug4: 認領成功後自動開啟補充資訊 dialog", () => {
  it("ClaimPackageDialog 應接受 onClaimSuccess prop", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain("onClaimSuccess");
    expect(src).toContain("onClaimSuccess?: (pkg: any) => void");
  });

  it("claimMutation onSuccess 應呼叫 onClaimSuccess 並傳入包裹資料", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain("if (claimedPkg && onClaimSuccess) onClaimSuccess(claimedPkg)");
  });

  it("ClaimPackageDialog 使用處應傳入 onClaimSuccess 回調", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain("onClaimSuccess={(pkg) => {");
    expect(src).toContain("setClaimInfoPkg(pkg)");
  });

  it("認領成功 toast 訊息應引導用戶補充資訊", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain("請補充商品資訊以完成入庫流程");
  });
});

// ─── Bug5：PENDING_INFO 包裹顯示拒絕原因 ───
describe("Bug5: PENDING_INFO 包裹卡片顯示 exceptionNote（拒絕原因）", () => {
  it("Packages.tsx PENDING_INFO 包裹應顯示 exceptionNote", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain('pkg.status === "PENDING_INFO" && pkg.exceptionNote');
    expect(src).toContain("拒絕原因：");
  });
});

// ─── Bug6：getAdminBadgeCounts 加入 pendingReview ───
describe("Bug6: getAdminBadgeCounts 包含 pendingReview 計數", () => {
  it("server/db/system.ts 應查詢 PENDING_INFO + PENDING_REVIEW 的包裹數量", () => {
    const src = readSrc("server/db/system.ts");
    expect(src).toContain('eq(packages.status, "PENDING_INFO")');
    expect(src).toContain('eq(packages.status, "PENDING_REVIEW")');
    // 確認兩者在同一個 or() 條件中
    const pendingInfoIdx = src.indexOf('"PENDING_INFO"');
    const pendingReviewIdx = src.indexOf('"PENDING_REVIEW"');
    expect(Math.abs(pendingInfoIdx - pendingReviewIdx)).toBeLessThan(200);
  });

  it("getAdminBadgeCounts 應返回 pendingReview 欄位", () => {
    const src = readSrc("server/db/system.ts");
    expect(src).toContain("pendingReview: pendingReviewPkgs[0]?.count ?? 0");
  });

  it("AdminDashboardLayout.tsx badgeMap 應包含 /admin/unclaimed 的計數", () => {
    const src = readSrc("client/src/components/AdminDashboardLayout.tsx");
    expect(src).toContain('"/admin/unclaimed"');
    expect(src).toContain("bc.pendingReview");
  });

  it("server/db/system.ts 應 import or 函式", () => {
    const src = readSrc("server/db/system.ts");
    expect(src).toMatch(/import\s*\{[^}]*\bor\b[^}]*\}\s*from\s*["']drizzle-orm["']/);
  });
});

// ─── Bug7：計費類型 SelectItem 錯字修正 ───
describe("Bug7: 計費類型 SelectItem 無錯字", () => {
  it("Packages.tsx 計費類型不應有「傢俣」錯字", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).not.toContain("傢俣");
  });

  it("Packages.tsx 計費類型不應有「冰算」錯字", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).not.toContain("冰算");
  });

  it("Packages.tsx 計費類型不應有「床墯」錯字", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).not.toContain("床墯");
  });

  it("Packages.tsx 計費類型應包含正確的「傢俱」", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain("一般傢俱");
    expect(src).toContain("特殊傢俱A");
    expect(src).toContain("特殊傢俱B");
    expect(src).toContain("特殊傢俱C");
  });

  it("Packages.tsx 計費類型應包含正確的「冰箱」", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain("冰箱");
  });

  it("Packages.tsx 計費類型應包含正確的「床墊」", () => {
    const src = readSrc("client/src/pages/dashboard/Packages.tsx");
    expect(src).toContain("床墊");
  });
});

// ─── Bug8：claimPackage 合併為一次 DB 寫入 ───
describe("Bug8: claimPackage 直接設為 PENDING_INFO，不先設 RECEIVED", () => {
  it("server/db/packages.ts claimPackage 應直接設 status=PENDING_INFO", () => {
    const src = readSrc("server/db/packages.ts");
    // 確認 claimPackage 函式中設定 PENDING_INFO
    const claimFnMatch = src.match(/export async function claimPackage[\s\S]*?^}/m);
    expect(claimFnMatch).not.toBeNull();
    expect(claimFnMatch![0]).toContain('"PENDING_INFO"');
    // 確認不再設定 RECEIVED
    expect(claimFnMatch![0]).not.toContain('"RECEIVED"');
  });

  it("server/db/packages.ts claimPackage 應同時設定 claimReviewStatus=pending_info", () => {
    const src = readSrc("server/db/packages.ts");
    expect(src).toContain('claimReviewStatus: "pending_info"');
  });

  it("server/routers/packages.ts claim mutation 不應有重複的 updatePackage 呼叫", () => {
    const src = readSrc("server/routers/packages.ts");
    // 找到 claim mutation 區塊
    const claimMutationMatch = src.match(/claim:\s*protectedProcedure[\s\S]*?return\s*\{[^}]*success[^}]*\}/);
    expect(claimMutationMatch).not.toBeNull();
    // 在 claim mutation 中不應有 updatePackage 呼叫（已合併至 claimPackage）
    expect(claimMutationMatch![0]).not.toContain("updatePackage(input.packageId");
  });
});
