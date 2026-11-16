import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, ShoppingBag } from "lucide-react";
import type { SaleMode } from "@shared/mall";
import {
  Empty,
  ErrorState,
  FeeNotice,
  Loading,
  MallShell,
  Notice,
  Pager,
  Photo,
  ShopUnavailable,
} from "./components";
import { minimumPrice, money } from "./helpers";

type CatalogSort =
  | "RECOMMENDED"
  | "NEWEST"
  | "WAREHOUSE_PRICE_ASC"
  | "WAREHOUSE_PRICE_DESC";
const sortOptions: { value: CatalogSort; label: string }[] = [
  { value: "RECOMMENDED", label: "推薦順序" },
  { value: "NEWEST", label: "最新上架" },
  { value: "WAREHOUSE_PRICE_ASC", label: "送倉價：低到高" },
  { value: "WAREHOUSE_PRICE_DESC", label: "送倉價：高到低" },
];
export default function Mall() {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [saleMode, setSaleMode] = useState<SaleMode | undefined>();
  const [sort, setSort] = useState<CatalogSort>("RECOMMENDED");
  const config = trpc.mall.config.useQuery();
  const input = useMemo(
    () => ({ search: search || undefined, page, limit: 12, saleMode, sort }),
    [search, page, saleMode, sort]
  );
  const catalog = trpc.mall.listProducts.useQuery(input, {
    enabled: config.data?.enabled === true,
  });
  const clearSearch = () => {
    setDraft("");
    setSearch("");
    setPage(1);
  };
  return (
    <MallShell title="採購商城" back="/" wide>
      <div className="mall-store-info">
        <p className="flex items-center gap-2 font-semibold">
          <ShoppingBag className="h-4 w-4" />
          小跑豬自營商品
        </p>
        <p className="text-muted-foreground">新台幣全額轉帳 · 客服人工核款</p>
      </div>
      {config.isLoading ? (
        <Loading />
      ) : config.error ? (
        <ErrorState retry={() => void config.refetch()} />
      ) : !config.data?.enabled ? (
        <ShopUnavailable />
      ) : (
        <>
          <form
            className="mall-search"
            role="search"
            onSubmit={e => {
              e.preventDefault();
              setSearch(draft.trim());
              setPage(1);
            }}
          >
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-4 h-5 w-5 text-muted-foreground" />
              <Input
                aria-label="搜尋商品"
                value={draft}
                maxLength={100}
                onChange={e => setDraft(e.target.value)}
                placeholder="搜尋想買的商品"
                className="h-12 pl-10 text-base"
              />
            </div>
            <Button type="submit" className="h-12 px-5">
              搜尋
            </Button>
          </form>
          <FeeNotice />
          {config.data.notices.map((notice, i) => (
            <Notice key={i}>{notice}</Notice>
          ))}
          <div className="mall-catalog-toolbar">
            <div
              className="mall-filter-tabs"
              role="group"
              aria-label="商品供貨篩選"
            >
              {(
                [
                  { value: undefined, label: "全部" },
                  { value: "IN_STOCK", label: "現貨" },
                  { value: "PREORDER", label: "預購" },
                ] as const
              ).map(tab => (
                <button
                  key={tab.label}
                  type="button"
                  aria-pressed={saleMode === tab.value}
                  onClick={() => {
                    setSaleMode(tab.value);
                    setPage(1);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <select
              className="mall-sort"
              aria-label="全商城商品排序"
              value={sort}
              onChange={e => {
                setSort(e.target.value as CatalogSort);
                setPage(1);
              }}
            >
              {sortOptions.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-muted-foreground">
            起價與價格排序以商品全部有效規格的最低送倉價為準；現貨／預購篩選不變更各規格價格。
          </p>
          {search && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>搜尋：「{search}」</span>
              <Button variant="ghost" onClick={clearSearch}>
                清除搜尋
              </Button>
            </div>
          )}
          {catalog.isLoading ? (
            <Loading text="正在尋找商品…" />
          ) : catalog.error ? (
            <ErrorState retry={() => void catalog.refetch()} />
          ) : !catalog.data?.items.length ? (
            <Empty
              title={
                search || saleMode ? "沒有符合條件的商品" : "目前尚無可選購商品"
              }
            >
              <p className="text-muted-foreground">
                {search || saleMode
                  ? "試試其他關鍵字或供貨方式。"
                  : "歡迎稍後再來逛逛，既有訂單仍可查看。"}
              </p>
              {(search || saleMode) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    clearSearch();
                    setSaleMode(undefined);
                  }}
                >
                  查看全部商品
                </Button>
              )}
            </Empty>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">
                  {search
                    ? "搜尋結果"
                    : saleMode === "IN_STOCK"
                      ? "現貨商品"
                      : saleMode === "PREORDER"
                        ? "預購商品"
                        : "所有商品"}
                </h2>
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  共 {catalog.data.total} 件
                </p>
              </div>
              <div className="mall-product-grid" aria-busy={catalog.isFetching}>
                {catalog.data.items.map(product => {
                  const warehousePrice =
                    product.fromWarehousePrice === undefined
                      ? minimumPrice(product, "WAREHOUSE")
                      : product.fromWarehousePrice;
                  const directPrice = minimumPrice(product, "DIRECT_TW");
                  return (
                    <Link
                      key={product.id}
                      href={`/mall/product/${product.id}`}
                      className="mall-product-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Photo
                        url={product.imageUrls[0]}
                        alt={product.name}
                        className="aspect-square"
                      />
                      <div className="mall-product-card-body">
                        <h3 className="mall-product-name">{product.name}</h3>
                        <div className="flex flex-wrap gap-1">
                          {product.skus.some(
                            s => s.isActive && s.saleMode === "IN_STOCK"
                          ) && <Badge variant="secondary">現貨</Badge>}
                          {product.skus.some(
                            s => s.isActive && s.saleMode === "PREORDER"
                          ) && <Badge variant="outline">預購</Badge>}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          指定倉：{product.warehouse.name}
                        </p>
                        <p className="mall-product-price mall-price">
                          <small className="block">送倉價</small>
                          {warehousePrice ? (
                            <>
                              {money(warehousePrice)} <small>起</small>
                            </>
                          ) : (
                            "暫無可售規格"
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          直送台灣{" "}
                          {directPrice
                            ? `${money(directPrice)} 起`
                            : "暫無可售規格"}
                        </p>
                        <p className="text-xs font-medium text-primary">
                          選規格 · 查看詳情 →
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
              <Pager
                page={catalog.data.page}
                hasMore={catalog.data.hasMore}
                busy={catalog.isFetching}
                onPage={setPage}
              />
            </>
          )}
        </>
      )}
    </MallShell>
  );
}
