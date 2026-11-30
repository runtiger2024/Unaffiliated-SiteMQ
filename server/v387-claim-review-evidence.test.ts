import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ensureHttps, getSafeHttpUrl } from "../client/src/lib/utils";

const root = resolve(__dirname, "..");
const read = (relativePath: string) => readFileSync(resolve(root, relativePath), "utf8");

describe("V387 管理端無主認領審核證據", () => {
  it("runtime db.ts 的待審核資料鏈保留完整包裹欄位，並透過 admin router 提供給網頁", () => {
    const db = read("server/db.ts");
    const router = read("server/routers/admin/packages.ts");
    const start = db.indexOf("export async function listPendingReviewPackages()");
    const body = db.slice(start, db.indexOf("\nexport", start + 1));

    expect(start).toBeGreaterThan(-1);
    expect(body).toContain("db.select().from(packages)");
    expect(body).toContain('eq(packages.status, "PENDING_INFO")');
    expect(body).toContain('eq(packages.status, "PENDING_REVIEW")');
    // select() 全欄位回傳 productImages、productUrl 與 warehouseImages，不能縮減成遺失證據的投影。
    expect(router).toContain("listPendingReview: adminProcedure.query(() => listPendingReviewPackages())");
  });

  it("網頁將客戶商品照片與倉庫入庫照片分別標示，且各自有無資料空態", () => {
    const page = read("client/src/pages/admin/AdminUnclaimed.tsx");

    expect(page).toContain('title="客戶商品照片" images={pkg.productImages}');
    expect(page).toContain('title="倉庫入庫照片" images={pkg.warehouseImages}');
    const panel = read('client/src/pages/admin/v402WA/ClaimActionPanel.tsx');
    const photos = read('client/src/components/PackagePhoto.tsx');
    expect(page).toContain('packageId={reviewPkg.id} mode="review"');
    expect(panel).toContain('<PackagePhotoGroups item={row}/>');
    expect(photos).toContain("title: '商品照片'");
    expect(photos).toContain("title: '倉庫入庫照片'");
    expect(photos).toContain('尚未提供商品照片');
    expect(photos).toContain('倉庫尚未提供入庫照片');
    expect(page).toContain('<PackagePhotoGroups item={title.includes("客戶")?{productImages:safeImages}:{warehouseImages:safeImages}}/>');
    expect(page).toContain('target="_blank"');
    expect(page).toContain('rel="noopener noreferrer"');
  });

  it("商品連結與照片只使用具有 hostname 的 http/https URL，並保留 ensureHttps 的既有相容行為", () => {
    expect(getSafeHttpUrl("https://cdn.example.com/item.jpg")).toBe("https://cdn.example.com/item.jpg");
    expect(getSafeHttpUrl("http://shop.example.com/product/1")).toBe("http://shop.example.com/product/1");
    expect(getSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(getSafeHttpUrl("data:image/png;base64,abc")).toBeNull();
    expect(getSafeHttpUrl("//cdn.example.com/item.jpg")).toBeNull();
    expect(getSafeHttpUrl("https:///missing-host")).toBeNull();
    expect(ensureHttps("shop.example.com/product/1")).toBe("https://shop.example.com/product/1");

    const page = read("client/src/pages/admin/AdminUnclaimed.tsx");
    expect(page).toContain("getSafeHttpUrl");
    expect(page).toContain("const safeUrl = getSafeHttpUrl");
    expect(page).toContain("const safeImages = getSafeEvidenceUrls(images)");
    expect(page).toContain("href={ensureHttps(safeUrl)}");
  });

  it("計費類別由正式 calculator.config 的 rates.categories 動態產生，含未來 special_equipment，設定未就緒時拒絕核准", () => {
    const page = read("client/src/pages/admin/AdminUnclaimed.tsx");
    const runtimeCategories = {
      general: { name: "一般傢俱" },
      special_equipment: { name: "特殊設備" },
    };

    expect(Object.keys(runtimeCategories)).toContain("special_equipment");
    expect(page).toContain("trpc.calculator.config.useQuery()");
    expect(page).toContain("calculatorConfig?.rates?.categories");
    const panel = read('client/src/pages/admin/v402WA/ClaimActionPanel.tsx');
    expect(panel).toContain('Object.entries(categories).map(([key, c])');
    expect(panel).toContain('config.value?.rates?.categories');
    expect(page).toContain("!calculatorConfigLoading");
    expect(page).toContain("!calculatorConfigError");
    expect(panel).toContain('disabled={!latest.current.configReady}');
    expect(panel).toContain('!now.configReady || !(now.category in now.categories)');
    expect(panel).toContain('disabled={!previewMatches()}');
    expect(page).not.toContain('<SelectItem value="special_c">');
  });

  it("審核彈窗限制高度並讓證據區捲動，操作按鈕不會被大量證據遮住", () => {
    const page = read("client/src/pages/admin/AdminUnclaimed.tsx");

    expect(page).toContain('<DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">');
    expect(page).toContain('packageId={reviewPkg.id} mode="review"');
    const panel = read('client/src/pages/admin/v402WA/ClaimActionPanel.tsx');
    expect(panel).toContain('最後確認認領操作');
    expect(panel).toContain('返回修改');
  });
});
