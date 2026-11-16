import { useMemo, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import type { DeliveryMode, MallProductDTO } from "@shared/mall";
import {
  DeliveryPicker,
  ErrorState,
  FeeNotice,
  Loading,
  MallShell,
  Notice,
  Photo,
  ShopUnavailable,
  panelClass,
} from "./components";
import {
  errorMessage,
  imageUrl,
  money,
  quantityValue,
  routeId,
  saleText,
  skuText,
} from "./helpers";

function ProductOptions({ product }: { product: MallProductDTO }) {
  const { user, loading, error } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const skus = product.skus.filter(s => s.isActive);
  const [skuId, setSkuId] = useState<number | null>(null);
  const [mode, setMode] = useState<DeliveryMode>("WAREHOUSE");
  const [quantity, setQuantity] = useState("1");
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [added, setAdded] = useState(false);
  const sku = skus.find(s => s.id === skuId) ?? null;
  const gallery = useMemo(
    () =>
      Array.from(
        new Set(
          [sku?.imageUrl, ...product.imageUrls].filter(
            (url): url is string => !!imageUrl(url)
          )
        )
      ),
    [sku?.imageUrl, product.imageUrls]
  );
  const qty = sku ? quantityValue(quantity, sku.availableQuantity) : null;
  const add = trpc.mall.addCart.useMutation({
    onSuccess: async () => {
      await utils.mall.cart.invalidate();
      setAdded(true);
      toast.success("已加入購物車");
    },
    onError: e =>
      toast.error(errorMessage(e, "加入購物車未完成，請稍後再試。")),
  });
  return (
    <>
      <div className="grid items-start gap-7 lg:grid-cols-[1.2fr_1fr]">
        <section aria-label="商品圖片" className="space-y-3">
          <Photo
            url={gallery[galleryIndex] ?? gallery[0]}
            alt={product.name}
            className="aspect-square rounded-2xl border bg-card"
          />
          {gallery.length > 1 && (
            <div className="grid grid-cols-5 gap-2">
              {gallery.map((url, index) => (
                <button
                  key={`${url}-${index}`}
                  type="button"
                  aria-label={`查看商品圖片 ${index + 1}`}
                  aria-pressed={galleryIndex === index}
                  onClick={() => setGalleryIndex(index)}
                  className={`overflow-hidden rounded-xl border-2 focus-visible:ring-2 focus-visible:ring-primary ${galleryIndex === index ? "border-primary" : "border-transparent"}`}
                >
                  <Photo url={url} alt={`${product.name} 圖片 ${index + 1}`} />
                </button>
              ))}
            </div>
          )}
        </section>
        <section className={`${panelClass} space-y-5`}>
          <p className="text-sm text-muted-foreground">
            指定倉庫：{product.warehouse.name}（{product.warehouse.code}）
          </p>
          <h2 className="text-2xl font-bold">{product.name}</h2>
          <fieldset className="space-y-3">
            <legend className="mb-2 font-semibold">選擇顏色／尺寸／款式</legend>
            {skus.length ? (
              <div className="grid gap-3">
                {skus.map(option => (
                  <button
                    type="button"
                    key={option.id}
                    aria-pressed={skuId === option.id}
                    onClick={() => {
                      setSkuId(option.id);
                      setQuantity("1");
                      setGalleryIndex(0);
                      setAdded(false);
                    }}
                    className={`rounded-xl border p-3 text-left focus-visible:ring-2 focus-visible:ring-primary ${skuId === option.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"}`}
                  >
                    <p className="font-medium">{skuText(option)}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {saleText(option)}・
                      {option.availableQuantity > 0
                        ? `可售 ${option.availableQuantity} 件`
                        : "目前售完"}
                    </p>
                    <p className="mt-2 text-sm">
                      送倉 {money(option.warehousePrice)} ／ 直送{" "}
                      {money(option.directPrice)}
                    </p>
                  </button>
                ))}
              </div>
            ) : (
              <Notice warning>目前沒有可售規格。</Notice>
            )}
          </fieldset>
          {sku && (
            <>
              <Badge variant="secondary">{saleText(sku)}</Badge>
              <DeliveryPicker
                value={mode}
                onChange={value => {
                  setMode(value);
                  setAdded(false);
                }}
                disabled={add.isPending}
              />
              <div className="rounded-xl bg-primary/5 p-4">
                <p className="text-sm">
                  {mode === "WAREHOUSE" ? "送倉單價" : "直送台灣單價"}
                </p>
                <p className="mt-1 text-3xl font-bold text-primary">
                  {money(
                    mode === "WAREHOUSE" ? sku.warehousePrice : sku.directPrice
                  )}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="product-quantity">
                  購買數量（可售 {sku.availableQuantity} 件）
                </Label>
                <Input
                  id="product-quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={Math.min(10000, sku.availableQuantity)}
                  value={quantity}
                  onChange={e => {
                    setQuantity(e.target.value);
                    setAdded(false);
                  }}
                  disabled={add.isPending}
                  className="h-12 text-base"
                />
                {qty === null && (
                  <p className="text-sm text-destructive">
                    請選擇可售範圍內的整數數量。
                  </p>
                )}
              </div>
            </>
          )}
          <Button
            className="h-12 w-full text-base"
            disabled={
              loading ||
              !!error ||
              add.isPending ||
              !sku ||
              qty === null ||
              !product.isActive
            }
            onClick={() => {
              if (!user) {
                navigate(getLoginUrl(`/mall/product/${product.id}`));
                return;
              }
              if (sku && qty)
                add.mutate({
                  skuId: sku.id,
                  quantity: qty,
                  deliveryMode: mode,
                });
            }}
          >
            {add.isPending
              ? "加入中…"
              : !sku
                ? "請先選擇規格"
                : !user
                  ? "登入後加入購物車"
                  : "加入購物車"}
          </Button>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              無法確認登入狀態，請重新整理。
            </p>
          )}
          {added && (
            <Button asChild variant="outline" className="h-12 w-full">
              <Link href="/mall/cart">前往購物車</Link>
            </Button>
          )}
        </section>
      </div>
      <FeeNotice />
      <section className={panelClass}>
        <h2 className="mb-4 text-xl font-semibold">商品介紹</h2>
        <p className="whitespace-pre-wrap break-words leading-relaxed">
          {product.description || "商品說明尚待補充，如有選購問題請聯絡客服。"}
        </p>
      </section>
      <section className={panelClass}>
        <h2 className="mb-3 text-lg font-semibold">指定倉庫</h2>
        <p>
          {product.warehouse.name}（{product.warehouse.code}）
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {product.warehouse.postalCode} {product.warehouse.address}
        </p>
      </section>
    </>
  );
}
export default function Product() {
  const [, params] = useRoute<{ id: string }>("/mall/product/:id");
  const id = routeId(params?.id);
  const config = trpc.mall.config.useQuery();
  const product = trpc.mall.product.useQuery(
    { id: id ?? 1 },
    { enabled: id !== null && config.data?.enabled === true }
  );
  return (
    <MallShell title="商品詳情" wide>
      {id === null ? (
        <Notice warning>找不到此商品，請返回商城重新選購。</Notice>
      ) : config.isLoading ? (
        <Loading />
      ) : config.error ? (
        <ErrorState retry={() => void config.refetch()} />
      ) : !config.data?.enabled ? (
        <ShopUnavailable />
      ) : product.isLoading ? (
        <Loading />
      ) : product.error ? (
        <ErrorState
          text="此商品目前無法查看，請返回商城或重試。"
          retry={() => void product.refetch()}
        />
      ) : product.data ? (
        <ProductOptions key={product.data.id} product={product.data} />
      ) : (
        <Notice>找不到此商品。</Notice>
      )}
    </MallShell>
  );
}
