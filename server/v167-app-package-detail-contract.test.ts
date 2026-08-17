import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V167 客戶端包裹照片與分箱詳情契約", () => {
  it("App 型別與 API 取得 user-bound 詳情，包含既有照片與分箱欄位", () => {
    const client = read("../piggy-mobile/src/api/client.ts");
    expect(client).toContain("productImages?: string[] | null");
    expect(client).toContain("warehouseImages?: string[] | null");
    expect(client).toContain("arrivedBoxesJson?: PackageBoxDetail[] | null");
    expect(client).toContain("packageDetail: (id: number)");
    expect(client).toContain("`/api/v1/packages/${id}`");
  });

  it("詳情畫面呈現照片、分箱尺寸重量材積與倉庫備註，且包裹列表保留集運勾選入口", () => {
    const detail = read("../piggy-mobile/app/package-detail.tsx");
    const list = read("../piggy-mobile/app/packages.tsx");
    expect(detail).toContain("商品照片");
    expect(detail).toContain("倉庫入庫照片");
    expect(detail).toContain("已入庫分箱明細");
    expect(detail).toContain("材積：{cbm.toFixed(3)} CBM");
    expect(detail).toContain("倉庫備註");
    expect(list).toContain("合併包裹並申請集運");
    expect(list).toContain('pathname: "/package-detail"');
  });
});
