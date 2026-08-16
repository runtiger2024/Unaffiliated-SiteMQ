import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

describe("V119：管理端活動日誌進階篩選", () => {
  it("既有活動日誌程序應接受 App 傳入的 ISO 日期並保留 userId 篩選", () => {
    const router = read("server/routers/admin/content.ts");
    expect(router).toContain("startDate: z.coerce.date().optional()");
    expect(router).toContain("endDate: z.coerce.date().optional()");
    expect(router).toContain("userId: z.number().optional()");
  });

  it("管理端應提供操作、管理員、起訖日期的中文篩選入口", () => {
    const page = read("../piggy-admin-mobile/app/admin/activity-logs.tsx");
    expect(page).toContain("管理員 ID（選填）");
    expect(page).toContain("開始日期 YYYY-MM-DD（選填）");
    expect(page).toContain("結束日期 YYYY-MM-DD（選填）");
    expect(page).toContain("T23:59:59.999Z");
  });
});
