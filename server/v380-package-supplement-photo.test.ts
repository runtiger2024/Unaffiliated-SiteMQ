import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (relativePath: string) => readFileSync(resolve(here, relativePath), "utf8");

describe("V380：待補充包裹照片跨平台補件", () => {
  it("正式上傳端點接受 iPhone HEIC／HEIF，並將其交付為跨平台 JPEG", () => {
    const uploadRoute = read("./uploadRoute.ts");
    const storage = read("./storage.ts");

    expect(uploadRoute).toContain("heic|heif");
    expect(storage).toContain("const deliverAsJpeg = /^image\\/hei[cf]$/i.test(contentType)");
    expect(storage).toContain('...(deliverAsJpeg ? { format: "jpg" } : {})');
  });

  it("待補充資訊 API 會保存受控商品照片，且要求照片或商品連結至少一項", () => {
    const packages = read("./routers/packages.ts");

    expect(packages).toContain('productImages: z.array(z.string().url("商品照片網址格式無效")).max(5');
    expect(packages).toContain("請至少提供 1 張商品照片或商品連結，供報關與計價確認");
    expect(packages).toContain("productImages: input.productImages");
  });

  it("網站待補充表單提供照片上傳，並將圖片送交相同補件 API", () => {
    const packagesPage = read("../client/src/pages/dashboard/Packages.tsx");

    expect(packagesPage).toContain("productImages: string[]");
    expect(packagesPage).toContain("<ImageUpload value={claimInfoForm.productImages}");
    expect(packagesPage).toContain("productImages: claimInfoForm.productImages");
    expect(packagesPage).toContain("請至少提供一張商品照片或商品連結，供報關與計價確認");
  });
});
