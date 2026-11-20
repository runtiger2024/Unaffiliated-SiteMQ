import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const mobileRoot = "/home/ubuntu/piggy-mobile-full";
const readMobile = (path: string) => readFileSync(resolve(mobileRoot, path), "utf8");

describe("V378：網站與 App 傢俱多分箱試算契約", () => {
  it("正式後端以 items 陣列逐筆計價，並在整筆訂單層級計算附加費", () => {
    const calculator = read("server/routers/calculator.ts");

    expect(calculator).toContain("items: z.array(");
    expect(calculator).toContain("for (let index = 0; index < input.items.length; index++)");
    expect(calculator).toContain("calculateSeaOrderSurcharges(");
    expect(calculator).toContain("input.items.flatMap");
  });

  it("網站使用可新增的 items 表單並將所有項目一起傳送", () => {
    const home = read("client/src/pages/Home.tsx");

    expect(home).toContain("const [items, setItems]");
    expect(home).toContain("const addItem = useCallback");
    expect(home).toContain("加入下一件商品");
    expect(home).toMatch(/items:\s*items\.map\(\s*(?:it|\(\s*it\s*\))\s*=>\s*\(\s*\{/);
  });

  it("iOS／Android 對齊同一 items 計價契約與分箱說明", () => {
    const calculator = readMobile("app/calculator.tsx");
    const client = readMobile("src/api/client.ts");

    expect(calculator).toContain("const [boxes, setBoxes]");
    expect(calculator).toContain("items: boxes.map(toSeaQuoteItem)");
    expect(calculator).toContain("每箱重量費與材積費取較高者");
    expect(client).toContain("items: SeaQuoteItemInput[]");
  });
});
