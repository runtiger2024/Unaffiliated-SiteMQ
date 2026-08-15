import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf-8");
const packageJson = JSON.parse(readFileSync(resolve(__dirname, "../package.json"), "utf-8"));

describe("V95：客戶端集運單費用明細 PDF 下載", () => {
  it("使用 jsPDF 與 html2canvas 保留繁體中文內容並產生下載檔案", () => {
    expect(packageJson.dependencies.jspdf).toBeTruthy();
    expect(packageJson.dependencies.html2canvas).toBeTruthy();
    expect(source).toContain('import { jsPDF } from "jspdf"');
    expect(source).toContain('import html2canvas from "html2canvas"');
    expect(source).toContain("const handleDownloadFeePdf = async () =>");
    expect(source).toContain('pdf.save(`${detail.shipmentNo}-費用明細.pdf`)');
  });

  it("將離屏的收件人、包裹、加價與費用摘要轉為可跨頁的 PDF", () => {
    expect(source).toContain('ref={pdfContentRef}');
    expect(source).toContain("小跑豬物流－集運單費用明細");
    expect(source).toContain("包裹明細");
    expect(source).toContain("費用總計");
    expect(source).toContain("detail.breakdownJson?.surcharges?.map");
    expect(source).toContain("while (renderedHeight < imageHeight)");
    expect(source).toContain('pdf.addPage()');
  });

  it("提供產生中保護，並保留既有列印明細操作", () => {
    expect(source).toContain("disabled={pdfGenerating}");
    expect(source).toContain('title="下載費用明細 PDF"');
    expect(source).toContain('onClick={handlePrintPdf}');
    expect(source).toContain('title="列印費用明細"');
  });
});
