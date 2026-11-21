import type jsPDF from 'jspdf';
import type { QuoteDocumentModel, QuoteTable } from './quoteTemplate';

/** Layout only. Every line is wrapped and paginated; accepted amounts remain untouched. */
export function renderQuotePdf(doc: jsPDF, model: QuoteDocumentModel, font = 'NotoSansTC') {
  const left = 18, right = 192, width = right - left, bottom = 277;
  let y = 20, page = 1;
  const set = (size = 9, color = '#222222') => { doc.setFont(font, 'normal'); doc.setFontSize(size); doc.setTextColor(color); };
  const lines = (v: string, w: number, size = 9): string[] => { set(size); return doc.splitTextToSize(v, w) as string[]; };
  const frame = () => { doc.setDrawColor('#929292'); doc.setLineWidth(0.2); doc.roundedRect(12, 12, 186, 274, 2, 2, 'S'); };
  const footer = () => { set(7, '#666666'); doc.text(`BBRO 小跑豬｜僅供試算，非付款或核費證明・第 ${page} 頁`, 105, 282, { align: 'center' }); };
  const newPage = () => { footer(); doc.addPage(); page++; frame(); y = 20; set(8, '#666666'); doc.text('BBRO 小跑豬・運費試算報價單（續頁）', left, y); y += 9; };
  const ensure = (height: number) => { if (y + height > bottom) newPage(); };
  const paragraph = (v: string, size = 9, color = '#333333', align: 'left' | 'center' | 'right' = 'left') => {
    for (const line of lines(v, width, size)) { ensure(6); set(size, color); doc.text(line, align === 'center' ? 105 : align === 'right' ? right : left, y + 4, { align }); y += 5; }
    y += 2;
  };
  const heading = (v: string) => { ensure(18); y += 3; paragraph(v, 10); doc.setDrawColor('#555555'); doc.line(left, y, right, y); y += 3; };
  const drawCells = (cells: string[], widths: number[], header = false, alignLast = false) => {
    const wrapped = cells.map((cell, i) => lines(cell, widths[i] - 4));
    // Flow one wrapped line at a time. Even a single very long cell may cross pages safely.
    const count = Math.max(1, ...wrapped.map(cell => cell.length));
    for (let line = 0; line < count; line++) {
      ensure(6); let x = left;
      cells.forEach((_, i) => {
        if (header) { doc.setFillColor('#eeeeee'); doc.rect(x, y, widths[i], 6, 'F'); }
        doc.setDrawColor('#b5b5b5'); doc.setLineWidth(0.15); doc.rect(x, y, widths[i], 6, 'S');
        set(9); doc.text(wrapped[i][line] ?? '', alignLast && i === cells.length - 1 ? x + widths[i] - 2 : x + 2, y + 4.2, { align: alignLast && i === cells.length - 1 ? 'right' : 'left' }); x += widths[i];
      }); y += 6;
    }
  };
  const table = (t: QuoteTable, widths: number[], alignLast = false) => {
    const header = () => drawCells(t.headers, widths, true);
    ensure(15); header();
    const rows = t.rows.length ? t.rows : [['未提供；待確認', ...Array(t.headers.length - 1).fill('')]];
    for (let i = 0; i < rows.length; i++) {
      // Split tall rows into wrapped-line fragments and repeat table header on continued pages.
      const wrapped = rows[i].map((cell, col) => lines(cell, widths[col] - 4));
      const count = Math.max(1, ...wrapped.map(cell => cell.length));
      for (let line = 0; line < count; line++) {
        if (y + 6 > bottom) { newPage(); header(); }
        drawCells(wrapped.map(cell => cell[line] ?? ''), widths, false, alignLast);
      }
      // Photos are optional existing inline bytes. Never download source images or fabricate one.
      if (t.images?.[i]) { ensure(17); try { doc.addImage(t.images[i]!, 'PNG', left + 2, y + 1, 14, 14); y += 17; } catch { /* Missing/unsupported photo does not affect amounts. */ } }
    }
    y += 3;
  };
  frame();
  if (model.logo) { try { doc.addImage(model.logo, 'PNG', 98, y, 14, 14); y += 17; } catch { /* Text branding is always present. */ } }
  paragraph(model.title, 17, '#222222', 'center'); paragraph(model.subtitle, 9, '#666666', 'center');
  if (model.sample) paragraph(model.sample, 10, '#b52128', 'center');
  table({ title: '', headers: ['文件資料', '日期與狀態'], rows: [[model.meta[0], model.meta[2]], [model.meta[1], model.meta[3]], [model.meta[4], model.meta[5]]] }, [87, 87]);
  doc.setDrawColor('#333333'); doc.setLineWidth(0.6); doc.line(left, y, right, y); y += 3;
  heading('報價資訊'); table({ title: '', headers: ['項目', '目前報價資料'], rows: model.info }, [38, 136]);
  heading(model.source.title); table(model.source, [65, 63, 27, 19]);
  heading('多箱計費明細');
  for (const box of model.boxes) { heading(box.title); table(box, [46, 128]); }
  if (!model.boxes.length) paragraph('待確認，請連線客服。');
  ensure(25);
  const cardWidth = (width - 6) / 4;
  const cardLines = model.highlights.map(card => lines(card.value, cardWidth - 4, 9));
  const cardHeight = 13 + Math.max(...cardLines.map(v => v.length)) * 5;
  ensure(cardHeight + 3);
  model.highlights.forEach((card, i) => {
    const x = left + (cardWidth + 2) * i; doc.setDrawColor('#aaaaaa'); doc.setLineWidth(0.2); doc.roundedRect(x, y, cardWidth, cardHeight, 1, 1, 'S');
    set(8, '#666666'); doc.text(`${card.label}（摘要）`, x + 2, y + 5); set(9); doc.text(cardLines[i], x + 2, y + 11);
  }); y += cardHeight + 4;
  heading('費用摘要（明細不重複加收）'); table({ title: '', headers: ['費用項目', '返回金額'], rows: model.fees }, [126, 48], true);
  ensure(14); doc.setDrawColor('#333333'); doc.setLineWidth(0.6); doc.line(left, y, right, y); y += 3;
  paragraph(`預估合計：${model.total}`, 16, '#b52128', 'right');
  model.notes.forEach(note => paragraph(note, 8, '#555555')); footer();
}
