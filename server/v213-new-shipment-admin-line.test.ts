import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V213 新集運單管理員 LINE 通知", () => {
  const source = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/shipments.ts", "utf8");

  it("僅取得已綁定 LINE 的管理員，並通知所有符合資格的帳號", () => {
    expect(source).toContain("const adminUsers = await getAdminUsersWithLine()");
    expect(source).toContain("for (const admin of adminUsers)");
    expect(source).toContain("lineUserId: admin.lineUserId");
  });

  it("推播包含客戶、會員編號、集運單、包裹數量、付款與建立時間", () => {
    expect(source).toContain("客戶：${customerName}");
    expect(source).toContain("會員編號：${memberNo}");
    expect(source).toContain("包裹數：${validPkgs.length} 件");
    expect(source).toContain("付款方式：${payLabel}");
    expect(source).toContain("建立時間：${createdAt}");
    expect(source).toContain('timeZone: "Asia/Taipei"');
  });

  it("使用後台集運單入口，且推播失敗不得阻斷已建立的集運單", () => {
    expect(source).toContain('event: "new_shipment_admin"');
    expect(source).toContain('actionUrl: `${siteBaseUrl}/admin/shipments`');
    expect(source).toContain(".catch(err => console.error(\"[LINE Push] Admin notify failed:\", err))");
    expect(source).toContain('console.error("[LINE Push] Admin shipment notify error:", err)');
  });
});
