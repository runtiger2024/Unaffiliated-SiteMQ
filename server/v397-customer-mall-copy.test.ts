import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../client/src/pages/mall/Mall.tsx", import.meta.url),
  "utf8"
);

describe("V397 customer mall catalog copy", () => {
  it("keeps both starting prices and specification access without redundant explanation", () => {
    expect(source).not.toContain(
      "起價為商品可售規格的最低價格，實際金額請選擇規格及配送方式查看。"
    );
    expect(source).toContain('<StartingPrice product={product} mode="WAREHOUSE" />');
    expect(source).toContain('<StartingPrice product={product} mode="DIRECT_TW" />');
    expect(source).toContain("選規格");
    expect(source).toContain("查看詳情");
  });
  it("does not expose server pagination implementation to shoppers", () => {
    expect(source).not.toContain("價格排序由伺服器");
    expect(source).not.toContain("在分頁前計算");
  });
});
