import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, ShoppingBag } from "lucide-react";
import type { SaleMode, CatalogSort } from "@shared/mall";
import { MallCatalogCard, MallCatalogFilters } from "@/components/mallCatalog";
import { Empty, ErrorState, FeeNotice, Loading, MallShell, Notice, Pager, ShopUnavailable } from "./components";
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
  const clearSearch = () => { setDraft(""); setSearch(""); setPage(1); };
  return (
    <MallShell title="採購商城" back="/" wide>
      <div className="mall-store-info"><p className="flex items-center gap-2 font-semibold"><ShoppingBag className="h-4 w-4" />小跑豬自營商品</p></div>
      {config.isLoading ? <Loading /> : config.error ? <ErrorState retry={() => void config.refetch()} /> : !config.data?.enabled ? <ShopUnavailable /> : (
        <>
          <form className="mall-search" role="search" onSubmit={e => { e.preventDefault(); setSearch(draft.trim()); setPage(1); }}>
            <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-4 h-5 w-5 text-muted-foreground" /><Input aria-label="搜尋商品" value={draft} maxLength={100} onChange={e => setDraft(e.target.value)} placeholder="搜尋想買的商品" className="h-12 pl-10 text-base" /></div>
            <Button type="submit" className="h-12 px-5">搜尋</Button>
          </form>
          <FeeNotice />
          {config.data.notices.map((notice, i) => <Notice key={i}>{notice}</Notice>)}
          <MallCatalogFilters saleMode={saleMode} sort={sort} onSaleMode={value => { setSaleMode(value); setPage(1); }} onSort={value => { setSort(value); setPage(1); }} />
          {search && <div className="flex flex-wrap items-center gap-2 text-sm"><span>搜尋：「{search}」</span><Button variant="ghost" onClick={clearSearch}>清除搜尋</Button></div>}
          {catalog.isLoading ? <Loading text="正在尋找商品…" /> : catalog.error ? <ErrorState retry={() => void catalog.refetch()} /> : !catalog.data?.items.length ? (
            <Empty title={search || saleMode ? "沒有符合條件的商品" : "目前尚無可選購商品"}>
              <p className="text-muted-foreground">{search || saleMode ? "試試其他關鍵字或供貨方式。" : "歡迎稍後再來逛逛，既有訂單仍可查看。"}</p>
              {(search || saleMode) && <Button variant="outline" onClick={() => { clearSearch(); setSaleMode(undefined); }}>查看全部商品</Button>}
            </Empty>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{search ? "搜尋結果" : saleMode === "IN_STOCK" ? "現貨商品" : saleMode === "PREORDER" ? "預購商品" : "所有商品"}</h2><p className="text-sm text-muted-foreground" aria-live="polite">共 {catalog.data.total} 件</p></div>
              <div className="mall-product-grid" aria-busy={catalog.isFetching}>{catalog.data.items.map(product => <MallCatalogCard key={product.id} product={product} />)}</div>
              <Pager page={catalog.data.page} hasMore={catalog.data.hasMore} busy={catalog.isFetching} onPage={setPage} />
            </>
          )}
        </>
      )}
    </MallShell>
  );
}
