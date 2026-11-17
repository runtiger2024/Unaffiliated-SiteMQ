import jsPDF from "jspdf";
import QRCode from "qrcode";
import { REMOTE_DELIVERY_DISCLAIMER } from "@shared/remoteDeliveryConfig";
import { isFinalPackedSeaExpressResult, seaExpressResultLines } from "@/lib/seaExpressQuoteUi";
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
  /** Form edits or unmount during font/assets loading invalidate this export. */
  isCurrent?: () => boolean;
}

export async function generateQuotePdf({ result, rules, quoteId, isCurrent = () => true }: QuotePdfOptions) {
  if (!isCurrent()) return;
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
    doc.setFont("NotoSansTC", style === "bold" ? "normal" : "normal");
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
  const dateStr = new Date().toLocaleDateString("zh-TW", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
  doc.text(`報價日期：${dateStr}`, pageWidth - margin, y + 10, { align: "right" });
  if (quoteId) {
    doc.text(`報價編號：#${quoteId}`, pageWidth - margin, y + 16, { align: "right" });
  }
  if (result.userLevelName) {
    doc.text(`會員等級：${result.userLevelName}`, pageWidth - margin, y + 22, { align: "right" });
  }

  y = 52;

  // V398 final-pack snapshots only. Legacy furniture/historical PDF path below is unchanged.
  if (isFinalPackedSeaExpressResult(result)) {
    setFont(10);
    doc.setTextColor("#374151");
    for (const paragraph of [...seaExpressResultLines(result), REMOTE_DELIVERY_DISCLAIMER, "本報價僅供預估，不是正式付款依據；實際費用須由倉庫與客服核對最後打包外箱、整包重量及適用費率。", `報價產生時間：${dateStr}`]) {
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

  doc.text("基本運費加總", margin + 3, y);
  doc.text(`NT$ ${result.initialSeaFreightCost?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
  y += 5;

  if (result.finalSeaFreightCost > result.initialSeaFreightCost) {
    doc.setTextColor("#d97706");
    doc.text(`未達單筆低消 (NT$${result.minimumCharge?.toLocaleString()})，以低消計`, margin + 3, y);
    doc.text(`NT$ ${result.minimumCharge?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
    y += 5;
    doc.setTextColor("#374151");
  }

  if (result.remoteFee > 0) {
    doc.text(`偏遠地區派送費 ($${result.remoteAreaRate}/CBM x ${result.totalCbm?.toFixed(2)} CBM)`, margin + 3, y);
    doc.text(`+NT$ ${result.remoteFee?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
    y += 5;
  }

  if (result.totalOverweightFee > 0) {
    doc.setTextColor("#ea580c");
    doc.text(`超重費（單件 ≥ ${result.overweightLimit}kg，整單收一次）`, margin + 3, y);
    doc.text(`+NT$ ${result.totalOverweightFee?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
    y += 5;
    doc.setTextColor("#374151");
  }

  if (result.totalOversizedFee > 0) {
    doc.setTextColor("#dc2626");
    doc.text(`超長費（任一邊 ≥ ${result.oversizedLimit}cm，整單收一次）`, margin + 3, y);
    doc.text(`+NT$ ${result.totalOversizedFee?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
    y += 5;
    doc.setTextColor("#374151");
  }

  if (result.isDiscounted) {
    doc.setTextColor("#059669");
    doc.text(`會員折扣 (${result.userLevelName}，${Math.round((1 - result.discountRate) * 100)}% off)`, margin + 3, y);
    doc.text(`-NT$ ${result.totalSaved?.toLocaleString()}`, pageWidth - margin - 3, y, { align: "right" });
    y += 5;
    doc.setTextColor("#374151");
  }

  // Final total
  drawLine(y, "#2563eb");
  y += 6;

  // Formula line
  setFont(8);
  doc.setTextColor("#6b7280");
  const formulaParts = [];
  if (result.finalSeaFreightCost > result.initialSeaFreightCost) {
    formulaParts.push(`低消 $${result.minimumCharge?.toLocaleString()}`);
  } else {
    formulaParts.push(`運費 $${result.initialSeaFreightCost?.toLocaleString()}`);
  }
  if (result.remoteFee > 0) formulaParts.push(`派送費 $${result.remoteFee?.toLocaleString()}`);
  if (result.totalOverweightFee > 0) formulaParts.push(`超重費 $${result.totalOverweightFee?.toLocaleString()}`);
  if (result.totalOversizedFee > 0) formulaParts.push(`超長費 $${result.totalOversizedFee?.toLocaleString()}`);
  doc.text(formulaParts.join(" + ") + ` = NT$ ${result.finalTotal?.toLocaleString()}`, pageWidth / 2, y, { align: "center" });
  y += 6;

  setFont(14);
  doc.setTextColor("#2563eb");
  doc.text(`預估總運費：NT$ ${result.finalTotal?.toLocaleString()}`, pageWidth / 2, y, { align: "center" });
  y += 8;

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
  doc.text("此報價單僅供參考，實際費用以出貨時的費率為準。", footerTextX, y);
  y += 4;
  doc.text("小跑豬家具專線 — 專業海運傢俱集運服務", footerTextX, y);
  y += 4;
  doc.text(`報價產生時間：${dateStr}`, footerTextX, y);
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
