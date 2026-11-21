import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MallProductDTO } from '../shared/mall';
vi.mock('wouter', () => ({ Link: ({ href, children, ...rest }: any) => createElement('a', { href, ...rest }, children) }));
import { MallCatalogCard, mallCatalogPrice } from '../client/src/components/mallCatalog';

const source = readFileSync(new URL('../client/src/pages/mall/Mall.tsx', import.meta.url), 'utf8');
const catalogSource = readFileSync(new URL('../client/src/components/mallCatalog.tsx', import.meta.url), 'utf8');
const product = (): MallProductDTO => ({
  id: 397, name: '合成商品名稱', description: '合成測試', imageUrls: [], warehouseId: 8,
  warehouse: { id: 8, code: 'SYNTHETIC', name: '合成測試倉', recipient: '', phone: '', postalCode: '', address: '', isDefault: true },
  isActive: true, sortOrder: 0, fromWarehousePrice: '123.45', fromDirectPrice: '678.90',
  createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z', skus: [],
});

describe('V397 customer mall catalog copy', () => {
  it('keeps both accepted starting prices and specification access through actual extracted card', () => {
    expect(source).toContain('MallCatalogCard');
    for (const content of [source, catalogSource]) expect(content).not.toContain('起價為商品可售規格的最低價格，實際金額請選擇規格及配送方式查看。');
    const p = product(); const before = JSON.stringify(p);
    expect(mallCatalogPrice(p, 'WAREHOUSE').amount).toBe('123.45');
    expect(mallCatalogPrice(p, 'DIRECT_TW').amount).toBe('678.90');
    const html = renderToStaticMarkup(createElement(MallCatalogCard, { product: p }));
    expect(html).toContain('送倉價'); expect(html).toContain('NT$ 123.45 起');
    expect(html).toContain('直送台灣 NT$ 678.90 起');
    expect(html).toContain('選規格'); expect(html).toContain('查看詳情');
    expect(html).toContain('href="/mall/product/397"'); expect(JSON.stringify(p)).toBe(before);
  });
  it('does not expose server pagination implementation to shoppers', () => {
    for (const content of [source, catalogSource]) {
      expect(content).not.toContain('價格排序由伺服器');
      expect(content).not.toContain('在分頁前計算');
    }
    const html = renderToStaticMarkup(createElement(MallCatalogCard, { product: product() }));
    expect(html).not.toContain('伺服器'); expect(html).not.toContain('分頁前');
  });
});
