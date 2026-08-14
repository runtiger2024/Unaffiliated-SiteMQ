import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

describe("V82 高頻查詢與可靠性回歸", () => {
  it("使用者刪除的所有關聯異動必須置於單一 transaction", () => {
    const source = read("server/db/users.ts");
    const start = source.indexOf("export async function deleteUserById");
    const end = source.indexOf("// ─── Export ───", start);
    const body = source.slice(start, end);
    expect(body).toContain("await db.transaction(async (tx) =>");
    expect(body).toContain("await tx.update(packages)");
    expect(body).toContain("await tx.update(shipments)");
    expect(body).toContain("await tx.delete(users)");
    expect(body).not.toContain("await db.delete(users)");
  });

  it("通知中心不可在頁面載入後自動將全部通知標示已讀", () => {
    const source = read("client/src/pages/dashboard/Notifications.tsx");
    expect(source).not.toContain("autoMarkFiredRef");
    expect(source).not.toContain("setTimeout(() => {\n      markAllReadMutation.mutate()")
    expect(source).toContain("全部已讀");
  });

  it("高頻通知與管理包裹清單必須顯示錯誤並允許重試", () => {
    const notifications = read("client/src/pages/dashboard/Notifications.tsx");
    const packages = read("client/src/pages/admin/AdminPackages.tsx");
    expect(notifications).toContain("isError");
    expect(notifications).toContain("重新載入");
    expect(packages).toContain("isError");
    expect(packages).toContain("包裹列表載入失敗");
  });

  it("分箱資訊不應在 hover 時逐筆請求，批量清關列印必須限制 50 筆", () => {
    const packages = read("client/src/pages/admin/AdminPackages.tsx");
    const shipments = read("client/src/pages/admin/AdminShipments.tsx");
    expect(packages).not.toContain("onMouseEnter={() => loadTooltipBoxes");
    expect(packages).toContain("點擊可管理與查看完整分箱資訊");
    expect(shipments).toContain("selectedIds.length > 50");
    expect(shipments).toContain("一次最多可列印 50 筆集運單");
  });
});
