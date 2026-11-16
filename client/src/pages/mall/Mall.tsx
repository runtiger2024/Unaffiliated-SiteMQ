import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search } from "lucide-react";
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
  panelClass,
} from "./components";
import { minimumPrice, money } from "./helpers";

export default function Mall() {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const config = trpc.mall.config.useQuery();
  const input = useMemo(
    () => ({ search: search || undefined, page, limit: 12 }),
    [search, page]
  );
  const catalog = trpc.mall.listProducts.useQuery(input, {
    enabled: config.data?.enabled === true,
  });
  return (
    <MallShell title="採購商城" back="/" wide>
      <div className="rounded-3xl border border-primary/15 bg-gradient-to-br from-primary/10 via-card to-card px-6 py-8 sm:px-9 sm:py-10">
        <p className="mb-2 font-semibold text-primary">小跑豬自營商品</p>
        <h2 className="text-2xl font-bold leading-snug sm:text-4xl">
          選好喜歡的商品，
          <br className="sm:hidden" />
          配送方式一次安排
        </h2>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          多款商品一起結帳，依指定倉庫與現貨／預購分批配送。商品與各規格售價以頁面最新資訊為準。
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild variant="outline" className="min-h-12 bg-card">
            <Link href="/mall/cart">查看購物車</Link>
          </Button>
          <Button asChild variant="outline" className="min-h-12 bg-card">
            <Link href="/mall/orders">我的採購訂單</Link>
          </Button>
        </div>
      </div>
      <FeeNotice />
      {config.isLoading ? (
        <Loading />
      ) : config.error ? (
        <ErrorState retry={() => void config.refetch()} />
      ) : !config.data?.enabled ? (
        <ShopUnavailable />
      ) : (
        <>
          {config.data.notices.map((notice, i) => (
            <Notice key={i}>{notice}</Notice>
          ))}
          <form
            onSubmit={e => {
              e.preventDefault();
              setSearch(draft.trim());
              setPage(1);
            }}
            className="flex gap-3"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3 top-4 h-5 w-5 text-muted-foreground" />
              <Input
                aria-label="搜尋商品"
                value={draft}
                maxLength={100}
                onChange={e => setDraft(e.target.value)}
                placeholder="搜尋商品名稱"
                className="h-12 bg-card pl-10 text-base"
              />
            </div>
            <Button type="submit" className="h-12 px-6">
              搜尋
            </Button>
          </form>
          {catalog.isLoading ? (
            <Loading />
          ) : catalog.error ? (
            <ErrorState retry={() => void catalog.refetch()} />
          ) : !catalog.data?.items.length ? (
            <Empty title={search ? "沒有符合搜尋的商品" : "目前尚無可選購商品"}>
              <p className="text-muted-foreground">
                {search
                  ? "請試試其他關鍵字。"
                  : "歡迎稍後再來逛逛，既有訂單仍可查看。"}
              </p>
            </Empty>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold">
                  {search ? `「${search}」搜尋結果` : "所有商品"}
                </h2>
                <p className="text-sm text-muted-foreground">
                  共 {catalog.data.total} 件
                </p>
              </div>
              <div className="grid grid-cols-1 gap-5 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {catalog.data.items.map(product => {
                  const warehousePrice = minimumPrice(product, "WAREHOUSE");
                  const directPrice = minimumPrice(product, "DIRECT_TW");
                  return (
                    <Link
                      key={product.id}
                      href={`/mall/product/${product.id}`}
                      className={`${panelClass} block transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
                    >
                      <Photo url={product.imageUrls[0]} alt={product.name} />
                      <div className="mt-4 space-y-2">
                        <p className="font-semibold leading-relaxed">
                          {product.name}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {product.skus.some(
                            s => s.isActive && s.saleMode === "IN_STOCK"
                          ) && <Badge variant="secondary">現貨</Badge>}
                          {product.skus.some(
                            s => s.isActive && s.saleMode === "PREORDER"
                          ) && <Badge variant="outline">預購</Badge>}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          指定倉庫：{product.warehouse.name}
                        </p>
                        <p className="font-bold text-primary">
                          送倉{" "}
                          {warehousePrice
                            ? `${money(warehousePrice)} 起`
                            : "暫無可售規格"}
                        </p>
                        <p className="text-sm">
                          直送{" "}
                          {directPrice
                            ? `${money(directPrice)} 起`
                            : "暫無可售規格"}
                        </p>
                        <p className="pt-1 text-sm text-primary">
                          查看商品與規格 →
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
