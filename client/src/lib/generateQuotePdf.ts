import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import type { CustomerFeeDocumentMeta } from '@shared/customerFeeDocument';
import type { CustomerFeeSummary } from '@shared/customerFeeSummary';
import { estimateFeeDocument } from '@shared/customerFeeDocument';
import { estimateFeeSummary } from '@shared/customerFeeSummary';
import { buildQuoteDocument, quoteExportIsCurrent, type QuoteExportBinding, type QuotePresentation } from './quoteTemplate';
import { renderQuotePdf } from './quotePdfRenderer';

// Existing Chinese-font flow, with the existing safe fallback. No image is fetched.
let fontLoaded = false;
let fontBase64: string | null = null;
export async function loadQuoteChineseFont(doc: jsPDF, strict = false) {
  if (!fontBase64) {
    try {
      const response = await fetch('https://cdn.jsdelivr.net/fontsource/fonts/noto-sans-tc@latest/chinese-traditional-400-normal.ttf');
      if (response.ok === false) throw new Error('字型暫時無法取得');
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = ''; bytes.forEach(byte => { binary += String.fromCharCode(byte); });
      fontBase64 = btoa(binary); fontLoaded = true;
    } catch (error) {
      if (strict) throw error;
      console.warn('Failed to load Chinese font, falling back to helvetica');
      return 'helvetica';
    }
  }
  doc.addFileToVFS('NotoSansTC-Regular.ttf', fontBase64);
  doc.addFont('NotoSansTC-Regular.ttf', 'NotoSansTC', 'normal');
  return fontLoaded ? 'NotoSansTC' : 'helvetica';
}
export interface QuotePdfOptions {
  result: any; rules: any; quoteId?: number;
  feeDocument?: CustomerFeeDocumentMeta; customerFeeSummary?: CustomerFeeSummary;
  /** Existing expiry / input / account guard must stay current through async font and QR work. */
  isCurrent?: () => boolean;
  /** Optional presentation only: caller supplies the currently bound input, never an account/profile fallback. */
  presentation?: QuotePresentation;
  presentationBinding?: QuoteExportBinding;
}
export async function generateQuotePdf({ result, rules, quoteId, feeDocument, customerFeeSummary, isCurrent: currentGuard = () => true, presentation, presentationBinding }: QuotePdfOptions) {
  const isCurrent = () => currentGuard() && quoteExportIsCurrent(presentationBinding);
  if (!isCurrent()) return;
  if (feeDocument && (feeDocument.kind !== 'estimate' || feeDocument.checkStatus === 'checked')) throw new Error('此匯出僅供試算，不可作為核費證明');
  const exportedAt = new Date();
  const model = buildQuoteDocument({ result, rules, meta: feeDocument ?? estimateFeeDocument(quoteId ?? 0, null), summary: customerFeeSummary ?? estimateFeeSummary(result), exportedAt, presentation });
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const font = await loadQuoteChineseFont(doc);
  if (!isCurrent()) return;
  // Keep the local QR stage (no provider/network image calls) and its late-completion guard.
  try { await QRCode.toDataURL(window.location.origin, { width: 200, margin: 1, color: { dark: '#333333', light: '#ffffff' } }); } catch { /* Optional local QR failure cannot fabricate document data. */ }
  if (!isCurrent()) return;
  renderQuotePdf(doc, model, font);
  if (!isCurrent()) return;
  const filename = quoteId ? `小跑豬報價單_${quoteId}.pdf` : `小跑豬報價單_${Date.now()}.pdf`;
  doc.save(filename);
}
