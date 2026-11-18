import jsPDF from "jspdf";
import QRCode from "qrcode";
import { REMOTE_DELIVERY_DISCLAIMER } from "@shared/remoteDeliveryConfig";
import { isFinalPackedSeaExpressResult, seaExpressResultLines } from "@/lib/seaExpressQuoteUi";
import type { CustomerFeeDocumentMeta } from "@shared/customerFeeDocument";
import type { CustomerFeeSummary } from "@shared/customerFeeSummary";
import { estimateFeeDocument, estimateFeeSummary, feeDocumentLines } from "@/lib/v402WS/components";
import { moneyText } from "@/lib/v402WS/state";
import { furnitureCostBasis, furnitureVolumeLine } from "@/lib/seaRateDisplay";

// Load Noto Sans TC font for Chinese support
let fontLoaded = false;
let fontBase64: string | null = null;

async function loadChineseFont(doc: jsPDF) {
  if (fontLoaded && fontBase64) {
    doc.addFileToVFS("NotoSansTC-Regular.ttf", fontBase64);
    doc.addFont("NotoSansTC-Regular.ttf", "NotoSansTC", "normal");
    return;
  }
  try {
    const resp = await fetch(
      "https://cdn.jsdelivr.net/fontsource/fonts/noto-sans-tc@latest/chinese-traditional-400-normal.ttf"
    );
    const buf = await resp.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    fontBase64 = btoa(binary);
    doc.addFileToVFS("NotoSansTC-Regular.ttf", fontBase64);
    doc.addFont("NotoSansTC-Regular.ttf", "NotoSansTC", "normal");
    fontLoaded = true;
  } catch {
    console.warn("Failed to load Chinese font, falling back to helvetica");
  }
}

// Load image as base64 data URL
async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url, { mode: "cors" });
    const blob = await resp.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// Generate QR Code as data URL
async function generateQrDataUrl(text: string): Promise<string | null> {
  try {
    return await QRCode.toDataURL(text, {
      width: 200,
      margin: 1,
      color: { dark: "#1e293b", light: "#ffffff" },
    });
  } catch {
    return null;
  }
}

const PIGGY_LOGO_URL = "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png";

interface QuotePdfOptions {
  result: any;
  rules: any;
  quoteId?: number;
  feeDocument?: CustomerFeeDocumentMeta;
  customerFeeSummary?: CustomerFeeSummary;
  /** Form edits or unmount during font/assets loading invalidate this export. */
  isCurrent?: () => boolean;
}

export async function generateQuotePdf({ result, rules, quoteId, feeDocument, customerFeeSummary, isCurrent = () => true }: QuotePdfOptions) {
  if (!isCurrent()) return;
  const exportedAt = new Date();
  const meta = feeDocument ?? estimateFeeDocument(quoteId ?? 0, null);
  const summary = customerFeeSummary ?? estimateFeeSummary(result);
  const documentLines = feeDocumentLines(meta, exportedAt);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  await loadChineseFont(doc);
  if (!isCurrent()) return;

  // Pre-load assets in parallel
  const calculatorUrl = `${window.location.origin}`;
  const [logoDataUrl, qrDataUrl] = await Promise.all([
    loadImageAsDataUrl(PIGGY_LOGO_URL),
    generateQrDataUrl(calculatorUrl),
  ]);
  if (!isCurrent()) return;

  const pageWidth = 210;
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const setFont = (size: number, style: "normal" | "bold" = "normal") => {
    doc.setFont(fontLoaded ? "NotoSansTC" : "helvetica", "normal");
    doc.setFontSize(size);
  };

  const drawLine = (yPos: number, color = "#e5e7eb") => {
    doc.setDrawColor(color);
    doc.setLineWidth(0.3);
    doc.line(margin, yPos, pageWidth - margin, yPos);
  };

  const checkPageBreak = (needed: number) => {
    if (y + needed > 280) {
      doc.addPage();
      y = margin;
    }
  };

  // ─── Header with Logo ───
  doc.setFillColor("#f8fafc");
  doc.rect(0, 0, pageWidth, 44, "F");

  // Add logo
  const logoSize = 14;
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, "PNG", margin, y + 2, logoSize, logoSize);
    } catch {
      // Logo failed to load, skip
    }
  }

  const textStartX = logoDataUrl ? margin + logoSize + 4 : margin;

  setFont(18);
  doc.setTextColor("#0f172a");
  doc.text(isFinalPackedSeaExpressResult(result) ? "小跑豬海快包裹" : "小跑豬家具專線", textStartX, y + 10);

  setFont(10);
  doc.setTextColor("#64748b");
  doc.text(isFinalPackedSeaExpressResult(result) ? "海快預估報價單（待客服覆核）" : "海運運費報價單", textStartX, y + 18);

  // Quote info on the right
  setFont(9);
  doc.setTextColor("#64748b");
  for (let i = 0; i < documentLines.length; i++) { doc.text(documentLines[i], pageWidth - margin, y + 7 + i * 5, { align: "right" }); }
  y = 64;

  // V398 final-pack snapshots only. Legacy furniture/historical PDF path below is unchanged.
  if (isFinalPackedSeaExpressResult(result)) {
    setFont(10);
    doc.setTextColor("#374151");
    for (const paragraph of [...seaExpressResultLines(result).filter(line => !line.startsWith("基本運費加總") && !line.startsWith("預估總運費")), ...summary.rows.map(row => `${row.label}：${moneyText(row.amount)}`), `預估合計：${moneyText(summary.total)}`, summary.notice, REMOTE_DELIVERY_DISCLAIMER, "本報價僅供預估，不是正式付款依據；實際費用須由倉庫與客服核對最後打包外箱、整包重量及適用費率。", `文件產生日期：${documentLines[documentLines.length - 1].replace("文件產生日期：", "")}`]) {
      const lines: string[] = doc.splitTextToSize(paragraph, contentWidth - 6);
      for (const line of lines) {
        checkPageBreak(6);
        doc.text(line, margin + 3, y);
        y += 5;
      }
      y += 3;
    }
    checkPageBreak(38);
    if (qrDataUrl) {
      try { doc.addImage(qrDataUrl, "PNG", margin, y, 28, 28); } catch { /* Existing optional QR fallback. */ }
    }
    const filename = quoteId ? `小跑豬海快預估報價單_${quoteId}.pdf` : `小跑豬海快預估報價單_${Date.now()}.pdf`;
    if (isCurrent()) doc.save(filename);
    return;
  }

  // ─── Items Table ───
  const items = result.allItemsData || [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const isVolWin = item.itemVolumeCost >= item.itemWeightCost;
    const volRate = item.rateInfo?.volumeRate || 0;
    const wgtRate = item.rateInfo?.weightRate || 0;

    checkPageBreak(60);

    // Item header
    doc.setFillColor("#f1f5f9");
    doc.roundedRect(margin, y, contentWidth, 8, 1, 1, "F");
    setFont(10);
    doc.setTextColor("#1e293b");
    doc.text(`${item.name || `商品 #${i + 1}`}`, margin + 3, y + 5.5);
    setFont(9);
    doc.setTextColor("#64748b");
    doc.text(`${item.rateInfo?.name || item.type}`, pageWidth - margin - 3, y + 5.5, { align: "right" });
    y += 12;

    // Item details
    setFont(9);
    doc.setTextColor("#374151");

    // Basic info row
    const infoItems = [
      `數量：${item.quantity} 件`,
      `單件重量：${item.singleWeight} kg`,
      `單件材積：${item.singleVolume} 材`,
    ];
    if (item.calcMethod === "dimensions") {
      infoItems.push(`尺寸：${item.length} x ${item.width} x ${item.height} cm`);
    } else {
      infoItems.push(`體積：${item.cbm} CBM`);
    }
    doc.text(infoItems.join("  |  "), margin + 3, y);
    y += 6;

    // Calculation formula
    setFont(8);
    doc.setTextColor("#6b7280");

    const volumeLines = doc.splitTextToSize(furnitureVolumeLine(item, rules), contentWidth - 6);
    checkPageBreak(volumeLines.length * 4.5 + 32);
    doc.text(volumeLines, margin + 3, y);
    y += volumeLines.length * 4.5;

    if (item.quantity > 1) {
      doc.text(`總材積：${item.singleVolume} x ${item.quantity} = ${item.totalVolume} 材  |  總重量：${item.singleWeight} x ${item.quantity} = ${item.totalWeight} kg`, margin + 3, y);
      y += 4.5;
    }

    // Two pricing comparison
    const volText = `材積費：${item.totalVolume} 材 x $${volRate}/材 = $${item.itemVolumeCost?.toLocaleString()}`;
    const wgtText = `重量費：${item.totalWeight} kg x $${wgtRate}/kg = $${item.itemWeightCost?.toLocaleString()}`;

    if (isVolWin) {
      doc.setTextColor("#059669");
      doc.text(`▶ ${volText}  ← ${item.itemVolumeCost === item.itemWeightCost ? "兩費同額" : "採用（較高）"}`, margin + 3, y);
      y += 4.5;
      doc.setTextColor("#9ca3af");
      doc.text(`  ${wgtText}`, margin + 3, y);
    } else {
      doc.setTextColor("#9ca3af");
      doc.text(`  ${volText}`, margin + 3, y);
      y += 4.5;
      doc.setTextColor("#059669");
      doc.text(`▶ ${wgtText}  ← 採用（較高）`, margin + 3, y);
    }
    y += 5;

    // Item total
    setFont(9);
    doc.setTextColor("#1e293b");
    doc.text(`本項運費（${furnitureCostBasis(item.itemWeightCost, item.itemVolumeCost)}）：`, margin + 3, y);
    doc.setTextColor("#2563eb");
    doc.text(`NT$ ${item.itemFinalCost?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
    y += 4;

    // Warnings
    if (item.hasOversizedItem) {
      setFont(8);
      doc.setTextColor("#dc2626");
      doc.text(`⚠ 此商品尺寸超長（任一邊 ≥ ${result.oversizedLimit}cm），整單加收超長費`, margin + 3, y);
      y += 4;
    }
    if (item.isOverweight) {
      setFont(8);
      doc.setTextColor("#dc2626");
      doc.text(`⚠ 此商品單件超重（≥ ${result.overweightLimit}kg），整單加收超重費`, margin + 3, y);
      y += 4;
    }

    drawLine(y);
    y += 5;
  }

  // ─── Summary Section ───
  checkPageBreak(60);

  doc.setFillColor("#eff6ff");
  doc.roundedRect(margin, y, contentWidth, 8, 1, 1, "F");
  setFont(11);
  doc.setTextColor("#1e40af");
  doc.text("費用總結", margin + 3, y + 5.5);
  y += 13;

  setFont(9);
  doc.setTextColor("#374151");

  // Itemized
  for (const item of items) {
    const isVolWin = item.itemVolumeCost >= item.itemWeightCost;
    doc.text(`${item.name || "商品"} (${furnitureCostBasis(item.itemWeightCost, item.itemVolumeCost)})`, margin + 3, y);
    doc.text(`NT$ ${item.itemFinalCost?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
    y += 5;
  }

  drawLine(y);
  y += 4;

  for (const row of summary.rows) { checkPageBreak(8); doc.text(row.label, margin + 3, y); doc.text(moneyText(row.amount), pageWidth - margin - 3, y, { align: "right" }); y += 6; }
  checkPageBreak(20); drawLine(y); y += 7; setFont(13); doc.text(`預估合計：${moneyText(summary.total)}`, pageWidth / 2, y, { align: "center" }); y += 8;
  setFont(9); const noticeLines = doc.splitTextToSize(summary.notice, contentWidth - 6); doc.text(noticeLines, margin + 3, y); y += noticeLines.length * 5;

  if (result.hasAnyOverweightItem) {
    setFont(9);
    doc.setTextColor("#dc2626");
    doc.text("⚠ 該貨物超重，請客戶於台灣端自行安排堆高機。", pageWidth / 2, y, { align: "center" });
    y += 6;
  }

  // Visible for every completed quote, including explicitly selected zero rates.
  const remoteNoticeLines = doc.splitTextToSize(REMOTE_DELIVERY_DISCLAIMER, contentWidth - 6);
  checkPageBreak(remoteNoticeLines.length * 5 + 10);
  setFont(10);
  doc.setTextColor("#92400e");
  doc.text(remoteNoticeLines, margin + 3, y);
  y += remoteNoticeLines.length * 5 + 5;

  // ─── Footer with QR Code ───
  checkPageBreak(50);
  y += 5;
  drawLine(y);
  y += 5;

  // QR Code section
  const qrSize = 28;
  const footerTextX = margin;
  const qrX = pageWidth - margin - qrSize;

  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, "PNG", qrX, y - 2, qrSize, qrSize);
    } catch {
      // QR code failed, skip
    }
  }

  // Footer text (left side, next to QR)
  setFont(8);
  doc.setTextColor("#64748b");
  doc.text("僅供預估，不是付款保證；正式費用依實際核對結果。", footerTextX, y);
  y += 4;
  doc.text("小跑豬家具專線 — 專業海運傢俱集運服務", footerTextX, y);
  y += 4;
  doc.text(`文件產生日期：${documentLines[documentLines.length - 1].replace("文件產生日期：", "")}`, footerTextX, y);
  y += 6;

  // QR code label
  if (qrDataUrl) {
    setFont(7);
    doc.setTextColor("#94a3b8");
    doc.text("掃碼線上試算", qrX + qrSize / 2, y + 12, { align: "center" });
  }

  // Company info line
  y += 4;
  setFont(7);
  doc.setTextColor("#94a3b8");
  doc.text("兩隻老虎國際貿易有限公司 | LINE: @piggy-express | Email: 2runtigers@gmail.com", footerTextX, y);

  // Save
  const filename = quoteId ? `小跑豬報價單_${quoteId}.pdf` : `小跑豬報價單_${Date.now()}.pdf`;
  if (isCurrent()) doc.save(filename);
}
