import { UiText } from "@/components/UiText";
import { Link } from 'wouter';
import type { CatalogSort, DeliveryMode, MallProductDTO, SaleMode } from '@shared/mall';
import { twdToCents } from '@shared/mall';
import type { MallPriceDTO } from '@shared/mallV397Pricing';
import { Badge } from '@/components/ui/badge';
import { Photo } from '@/pages/mall/components';
import { imageUrl, minimumPrice, money } from '@/pages/mall/helpers';

export const mallCatalogSortOptions: { value: CatalogSort; label: string }[] = [
  { value: 'RECOMMENDED', label: '推薦順序' }, { value: 'NEWEST', label: '最新上架' },
  { value: 'WAREHOUSE_PRICE_ASC', label: '送倉價：低到高' }, { value: 'WAREHOUSE_PRICE_DESC', label: '送倉價：高到低' },
  { value: 'DIRECT_PRICE_ASC', label: '直送台灣價：低到高' }, { value: 'DIRECT_PRICE_DESC', label: '直送台灣價：高到低' },
];
export function MallCatalogFilters({ saleMode, sort, onSaleMode, onSort }: { saleMode?: SaleMode; sort: CatalogSort; onSaleMode: (value?: SaleMode) => void; onSort: (value: CatalogSort) => void }) {
  return <div className="mall-catalog-toolbar">
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">商品供貨篩選
      <select className="mall-sort w-full" aria-label="商品供貨篩選" value={saleMode ?? 'ALL'} onChange={e => { const value = e.target.value; if (value === 'ALL' || value === 'IN_STOCK' || value === 'PREORDER') onSaleMode(value === 'ALL' ? undefined : value); }}>
        <option value="ALL">全部</option><option value="IN_STOCK">現貨</option><option value="PREORDER">預購</option>
      </select>
    </label>
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">商品排序
      <select className="mall-sort w-full" aria-label="全商城商品排序" value={sort} onChange={e => { if (mallCatalogSortOptions.some(o => o.value === e.target.value)) onSort(e.target.value as CatalogSort); }}>
        {mallCatalogSortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  </div>;
}
const validPrice = (value: unknown): value is string => { try { return typeof value === 'string' && twdToCents(value) > 0; } catch { return false; } };
const validInstant = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
/** This is a presentation check, not a quote or checkout authority. */
export function mallCatalogDiscount(pricing?: MallPriceDTO | null, now = Date.now()): boolean {
  const p = pricing?.promotion;
  return !!pricing && !!p && validPrice(pricing.originalPrice) && validPrice(pricing.effectivePrice) && pricing.salePrice === pricing.effectivePrice && twdToCents(pricing.effectivePrice) < twdToCents(pricing.originalPrice) && validInstant(p.startsAt) && validInstant(p.endsAt) && Date.parse(p.startsAt) <= now && now < Date.parse(p.endsAt);
}
export function mallCatalogPrice(product: MallProductDTO, mode: DeliveryMode, now = Date.now()) {
  const server = mode === 'WAREHOUSE' ? product.fromWarehousePrice : product.fromDirectPrice;
  let amount: string | null;
  try { amount = server === undefined ? minimumPrice(product, mode) : server; } catch { return { text: '價格待確認', amount: null, original: null }; }
  if (!validPrice(amount)) return { text: amount === null ? '暫無可售規格' : '價格待確認', amount: null, original: null };
  const price = product.skus.filter(s => s.isActive).map(s => mode === 'WAREHOUSE' ? s.warehousePricing : s.directPricing).find(p => p?.effectivePrice === amount && mallCatalogDiscount(p, now));
  return { text: money(amount), amount, original: price ? money(price.originalPrice) : null };
}
export function mallCatalogStockLabels(product: MallProductDTO) {
  return (['IN_STOCK', 'PREORDER'] as const).flatMap(mode => {
    const skus = product.skus.filter(s => s.isActive && s.saleMode === mode);
    if (!skus.length) return [];
    const label = mode === 'IN_STOCK' ? '現貨' : '預購';
    if (skus.some(s => Number.isInteger(s.availableQuantity) && s.availableQuantity > 0)) return [label];
    if (skus.some(s => !Number.isInteger(s.availableQuantity) || s.availableQuantity < 0)) return [`${label}數量待更新`];
    return [mode === 'IN_STOCK' ? '現貨售完' : '預購額滿'];
  });
}
export function MallCatalogCard({ product }: { product: MallProductDTO }) {
  const warehouse = mallCatalogPrice(product, 'WAREHOUSE'), direct = mallCatalogPrice(product, 'DIRECT_TW');
  return <Link href={`/mall/product/${product.id}`} className="mall-product-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <Photo url={product.imageUrls.find(url => imageUrl(url))} alt={product.name} className="aspect-square" />
    <div className="mall-product-card-body">
      <h3 className="mall-product-name" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{product.name}</h3>
      <div className="flex flex-wrap gap-1">{mallCatalogStockLabels(product).map(label => <Badge key={label} variant="secondary">{label}</Badge>)}</div>
      <p className="text-xs text-muted-foreground">指定倉：{product.warehouse.name}</p>
      <div className="mall-product-price mall-price" style={{ fontSize: 21 }}>
        <small className="block">送倉價</small><strong>{warehouse.text}{warehouse.amount ? ' 起' : ''}</strong>
      </div>
      {warehouse.original && <div className="flex flex-wrap items-center gap-1 text-xs"><del className="mall-original-price" aria-label="送倉原價">{warehouse.original}</del><Badge variant="outline">活動價</Badge></div>}
      <div className="text-xs text-muted-foreground">直送台灣 {direct.text}{direct.amount ? ' 起' : ''}</div>
      {direct.original && <div className="text-xs text-muted-foreground"><del aria-label="直送原價">{direct.original}</del>・活動價</div>}
      <p className="text-xs font-medium text-primary"><UiText id="copy.d5bef233251239671452" fallback={"選規格 · 查看詳情 →"} /></p>
    </div>
  </Link>;
}
