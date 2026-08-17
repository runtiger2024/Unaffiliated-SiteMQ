import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V173 原生集運費用明細列印與分享契約", () => {
  it("使用既有 Expo Print／Sharing，並將不受信任的訂單文字先 HTML 跳脫", () => {
    const detail = read("../piggy-mobile/app/shipment-detail.tsx");
    const packageJson = read("../piggy-mobile/package.json");
    expect(packageJson).toContain('"expo-print"');
    expect(packageJson).toContain('"expo-sharing"');
    expect(detail).toContain("Print.printToFileAsync");
    expect(detail).toContain("Print.printAsync");
    expect(detail).toContain("Sharing.shareAsync");
    expect(detail).toContain("const escapeHtml");
  });
  it("PDF 僅包含費用摘要，明確排除完整地址、電話與付款憑證", () => {
    const detail = read("../piggy-mobile/app/shipment-detail.tsx");
    const htmlSegment = detail.slice(detail.indexOf("function feeSummaryHtml"), detail.indexOf("export default function ShipmentDetailScreen"));
    expect(htmlSegment).not.toContain("item.phone");
    expect(htmlSegment).not.toContain("item.shippingAddress");
    expect(htmlSegment).not.toContain("paymentProof");
    expect(detail).toContain("不含收件電話、完整地址、付款憑證或身分資料");
  });
});
