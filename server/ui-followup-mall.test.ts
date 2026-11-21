import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MallProductDTO } from '@shared/mall';
const state = vi.hoisted(() => ({ enabled: true, calls: [] as any[], items: [] as MallProductDTO[] }));
vi.mock('wouter', () => ({ Link: ({ href, children, ...rest }: any) => createElement('a', { href, ...rest }, children), useLocation: () => ['/mall', vi.fn()] }));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/const', () => ({ getLoginUrl: () => '/fixture-login' }));
vi.mock('@/lib/trpc', () => ({ trpc: { mall: { config: { useQuery: () => ({ data: { enabled: state.enabled, notices: [] }, isLoading: false }) }, listProducts: { useQuery: (input: any, options: any) => { if (options.enabled) state.calls.push(input); return { data: options.enabled ? { items: state.items, total: state.items.length, page: 1, hasMore: false } : undefined, isLoading: false }; } } } } }));
import Mall from '@/pages/mall/Mall';
import { MallCatalogCard, MallCatalogFilters, mallCatalogDiscount, mallCatalogPrice, mallCatalogStockLabels, mallCatalogSortOptions } from '@/components/mallCatalog';
const now = Date.parse('2026-11-20T12:00:00Z');
const pricing = () => ({ originalPrice: '1200.00', effectivePrice: '1000.00', salePrice: '1000.00', skuRevision: 1, pricedAt: '2026-11-20T12:00:00Z', promotion: { id: 1, revision: 1, type: 'AMOUNT_OFF' as const, value: '200.0000', startsAt: '2026-11-01T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' } });
const product = (): MallProductDTO => ({ id: 5, name: '合成商城家具較長名稱兩行呈現', description: '合成資料', imageUrls: ['https://fixture.invalid/product.jpg'], warehouseId: 8, warehouse: { id: 8, code: 'FIXTURE', name: '合成測試倉', recipient: '', phone: '', postalCode: '', address: '', isDefault: true }, isActive: true, sortOrder: 0, fromWarehousePrice: '1000.00', fromDirectPrice: '2000.00', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z', skus: [{ id: 11, productId: 5, skuCode: 'SYNTHETIC', color: '米', size: '90', style: '', imageUrl: null, warehousePrice: '1200.00', directPrice: '2000.00', warehousePricing: pricing(), availableQuantity: 10, saleMode: 'IN_STOCK', isActive: true, leadTimeDays: null, batchKey: '' }] });
beforeEach(() => { state.enabled = true; state.calls = []; state.items = [product()]; });
describe('mall catalog presentation only', () => {
  it('actual card render keeps product route/URI, square picture, two-line clamp, NT$ and real compare-at', () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const html = renderToStaticMarkup(createElement(MallCatalogCard, { product: product() }));
    expect(html).toContain('href="/mall/product/5"'); expect(html).toContain('aspect-square'); expect(html).toContain('fixture.invalid/product.jpg'); expect(html).toContain('-webkit-line-clamp:2'); expect(html).toContain('NT$ 1,000'); expect(html).toContain('NT$ 1,200'); expect(html).toContain('活動價'); expect(html).not.toMatch(/銷量|五星|免運|優惠券|淘寶/); vi.restoreAllMocks();
  });
  it('complete original dropdown choices; choice callback preserves undefined sentinel mapping', () => {
    const sale = vi.fn(), sort = vi.fn();
    const tree = MallCatalogFilters({ saleMode: 'PREORDER', sort: 'DIRECT_PRICE_DESC', onSaleMode: sale, onSort: sort });
    const labels = tree.props.children as any[]; const supply = labels[0].props.children[1], order = labels[1].props.children[1];
    expect(supply.props.value).toBe('PREORDER'); expect(order.props.value).toBe('DIRECT_PRICE_DESC');
    supply.props.onChange({ target: { value: 'ALL' } }); expect(sale).toHaveBeenCalledWith(undefined);
    supply.props.onChange({ target: { value: 'IN_STOCK' } }); expect(sale).toHaveBeenLastCalledWith('IN_STOCK');
    order.props.onChange({ target: { value: 'WAREHOUSE_PRICE_ASC' } }); expect(sort).toHaveBeenCalledWith('WAREHOUSE_PRICE_ASC');
    order.props.onChange({ target: { value: 'INVENTED' } }); expect(sort).toHaveBeenCalledTimes(1);
    expect(mallCatalogSortOptions).toHaveLength(6);
    const html = renderToStaticMarkup(tree); expect(html.match(/<select/g)).toHaveLength(2); expect(html.match(/<option/g)).toHaveLength(9); expect(html).not.toContain('aria-pressed');
  });
  it.each(['0', '0.00', '-1', 'NaN', '1e3', '1.123'])('zero/invalid server start %s cannot use old SKU price or fake discount', amount => {
    const p = { ...product(), fromWarehousePrice: amount }; expect(mallCatalogPrice(p, 'WAREHOUSE', now)).toMatchObject({ amount: null, original: null, text: '價格待確認' }); expect(renderToStaticMarkup(createElement(MallCatalogCard, { product: p }))).not.toContain('NT$ 0');
  });
  it('real discount rejects no-promo, expiry, future, higher price and different SKU minimum', () => {
    expect(mallCatalogDiscount(pricing(), now)).toBe(true); expect(mallCatalogDiscount({ ...pricing(), promotion: null }, now)).toBe(false);
    expect(mallCatalogDiscount(pricing(), Date.parse('2026-12-01T00:00:00Z'))).toBe(false); expect(mallCatalogDiscount(pricing(), Date.parse('2026-10-01T00:00:00Z'))).toBe(false);
    expect(mallCatalogDiscount({ ...pricing(), effectivePrice: '1300.00', salePrice: '1300.00' }, now)).toBe(false);
    expect(mallCatalogPrice({ ...product(), fromWarehousePrice: '900.00' }, 'WAREHOUSE', now).original).toBeNull();
    expect(mallCatalogPrice({ ...product(), fromWarehousePrice: null }, 'WAREHOUSE', now).text).toBe('暫無可售規格');
  });
  it('stock and preorder follow active SKU inventory rather than fake sales', () => {
    const p = product(); p.skus[0].availableQuantity = 0; expect(mallCatalogStockLabels(p)).toEqual(['現貨售完']); p.skus[0].availableQuantity = NaN; expect(mallCatalogStockLabels(p)).toEqual(['現貨數量待更新']); p.skus[0].saleMode = 'PREORDER'; p.skus[0].availableQuantity = 2; expect(mallCatalogStockLabels(p)).toEqual(['預購']); p.skus[0].isActive = false; expect(mallCatalogStockLabels(p)).toEqual([]);
  });
  it('actual catalog keeps config gate, original query, search/form and count/paging', () => {
    const html = renderToStaticMarkup(createElement(Mall)); expect(state.calls).toEqual([{ search: undefined, page: 1, limit: 12, saleMode: undefined, sort: 'RECOMMENDED' }]); expect(html).toContain('role="search"'); expect(html).toContain('共 1 件');
    state.calls = []; state.enabled = false; const closed = renderToStaticMarkup(createElement(Mall)); expect(state.calls).toEqual([]); expect(closed).toContain('href="/mall/orders"'); expect(closed).not.toContain('mall-product-card');
  });
});
