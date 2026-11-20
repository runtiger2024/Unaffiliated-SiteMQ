import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ReadFreshness } from '../client/src/components/OperationFeedback';

const readAt = '2026-11-19T00:00:00Z';
describe('V404 customer read-time visibility boundary', () => {
  it('renders no timestamp, placeholder or empty container for an idle customer', () => {
    expect(renderToStaticMarkup(<ReadFreshness showReadTime={false} lastFetchedAt={readAt}/>)).toBe('');
    expect(renderToStaticMarkup(<ReadFreshness showReadTime={false}/>)).toBe('');
  });
  it('retains meaningful pending feedback without disclosing read time', () => {
    const html = renderToStaticMarkup(<ReadFreshness showReadTime={false} lastFetchedAt={readAt} pending/>);
    expect(html).toContain('正在更新，可繼續查看目前內容。');
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toMatch(/上次成功讀取|尚未取得資料|<time/);
  });
  it('retains failed-refresh feedback without disclosing read time', () => {
    const html = renderToStaticMarkup(<ReadFreshness showReadTime={false} lastFetchedAt={readAt} failed/>);
    expect(html).toContain('部分資料未更新，請重新整理。');
    expect(html).not.toMatch(/上次成功讀取|尚未取得資料|<time/);
  });
  it('preserves the existing default internal/admin timestamp and invalid-time guard', () => {
    expect(renderToStaticMarkup(<ReadFreshness lastFetchedAt={readAt}/>)).toContain('上次成功讀取');
    expect(renderToStaticMarkup(<ReadFreshness lastFetchedAt={readAt}/>)).toContain('<time>');
    expect(renderToStaticMarkup(<ReadFreshness lastFetchedAt="invalid"/>)).toContain('尚未取得資料');
    expect(renderToStaticMarkup(<ReadFreshness lastFetchedAt="invalid"/>)).not.toContain('Invalid Date');
  });
  it('explicitly hides all five customer callsites but keeps admin callsites unchanged', () => {
    const customers = ['components/v399HomeHub.tsx','pages/dashboard/Packages.tsx','pages/dashboard/Notifications.tsx','pages/mall/Cart.tsx','pages/mall/Wishlist.tsx'];
    const admins = ['pages/admin/AdminInvoices.tsx','pages/admin/AdminPayments.tsx','pages/admin/AdminTransfers.tsx','pages/admin/v394/WMReconciliation.tsx','pages/admin/v402WF/ShipmentReviewPanel.tsx','pages/admin/v402WF/InvoiceReviewPanel.tsx'];
    for (const name of customers) {
      const source = readFileSync(new URL(`../client/src/${name}`, import.meta.url), 'utf8');
      expect(source.match(/<ReadFreshness\b/g)?.length).toBe(1);
      expect(source).toMatch(/<ReadFreshness\s+showReadTime=\{false\}/);
    }
    for (const name of admins) {
      const source = readFileSync(new URL(`../client/src/${name}`, import.meta.url), 'utf8');
      expect(source).toContain('<ReadFreshness');
      expect(source).not.toContain('showReadTime={false}');
    }
  });
});
