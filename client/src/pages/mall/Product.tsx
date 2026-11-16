import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ShoppingCart, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import type { DeliveryMode, MallProductDTO } from "@shared/mall";
import { canonicalYouTubeUrl } from "@shared/mallV397Media";
import { ImageLightbox, SkuPrice, StartingPrice } from "./v397";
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
  quantityValue,
  routeId,
  saleText,
  skuText,
} from "./helpers";

type PurchaseIntent = "cart" | "buy";
function ProductOptions({ product }: { product: MallProductDTO }) {
  const { user, loading, error } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const skus = product.skus.filter(s => s.isActive);
  const [skuId, setSkuId] = useState<number | null>(null);
  const [mode, setMode] = useState<DeliveryMode>("WAREHOUSE");
  const [quantity, setQuantity] = useState("1");
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [added, setAdded] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [intent, setIntent] = useState<PurchaseIntent>("cart");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const owner = useRef(user?.id);
  owner.current = user?.id;
  const opener = useRef<HTMLButtonElement | null>(null);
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
  useEffect(() => {
    setGalleryIndex(0);
    setLightbox(false);
  }, [skuId, gallery]);
  const youtube = product.youtubeUrl
    ? canonicalYouTubeUrl(product.youtubeUrl)
    : null;
  const qty = sku ? quantityValue(quantity, sku.availableQuantity) : null;
  const add = trpc.mall.addCart.useMutation();
  const select = trpc.mall.updateCart.useMutation();
  const cannotPurchase =
    loading ||
    !!error ||
    busy ||
    add.isPending ||
    select.isPending ||
    !sku ||
    qty === null ||
    !product.isActive;
  const purchase = async (action: PurchaseIntent) => {
    if (cannotPurchase || lock.current || !sku || !qty) return;
    if (!user) {
      navigate(getLoginUrl(`/mall/product/${product.id}`));
      return;
    }
    lock.current = true;
    setBusy(true);
    const actingOwner = user.id;
    let cartAdded = false;
    try {
      const cart = await add.mutateAsync({
        skuId: sku.id,
        quantity: qty,
        deliveryMode: mode,
      });
      cartAdded = true;
      if (owner.current !== actingOwner) return;
      utils.mall.cart.setData(undefined, cart);
      setAdded(true);
      if (action === "buy") {
        const line = cart.items.find(
          item => item.skuId === sku.id && item.deliveryMode === mode
        );
        if (!line?.available)
          throw new Error(
            "已加入購物車，但此規格目前無法結帳，請至購物車確認。"
          );
        if (!line.selected) {
          const selected = await select.mutateAsync({
            id: line.id,
            selected: true,
          });
          if (owner.current !== actingOwner) return;
          utils.mall.cart.setData(undefined, selected);
        }
        setSheet(false);
        navigate(`/mall/checkout?item=${line.id}`);
      } else {
        setSheet(false);
        toast.success("已加入購物車");
      }
    } catch (e) {
      if (owner.current !== actingOwner) return;
      toast.error(
        errorMessage(
          e,
          cartAdded
            ? "商品已加入購物車，但結帳準備未完成；請至購物車確認，勿重複加入。"
            : "加入購物車未完成，請稍後再試。"
        )
      );
      await utils.mall.cart.invalidate();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const openOptions = (action: PurchaseIntent, target: HTMLButtonElement) => {
    opener.current = target;
    setIntent(action);
    setSheet(true);
  };
  const options = (prefix: string) => (
    <div className="space-y-5">
      <fieldset
        disabled={busy || add.isPending || select.isPending}
        className="space-y-3"
      >
        <legend className="mb-2 font-semibold">選擇顏色／尺寸／款式</legend>
        {skus.length ? (
          <div className="grid gap-2">
            {skus.map(option => (
              <button
                type="button"
                key={option.id}
                aria-pressed={skuId === option.id}
                disabled={
                  option.availableQuantity <= 0 ||
                  busy ||
                  add.isPending ||
                  select.isPending
                }
                onClick={() => {
                  setSkuId(option.id);
                  setQuantity("1");
                  setGalleryIndex(0);
                  setAdded(false);
                }}
                className={`rounded-xl border p-3 text-left disabled:cursor-not-allowed disabled:opacity-55 focus-visible:ring-2 focus-visible:ring-ring ${skuId === option.id ? "border-ring bg-secondary" : "border-border hover:border-ring"}`}
              >
                <p className="font-medium">{skuText(option)}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {saleText(option)}・
                  {option.availableQuantity > 0
                    ? `可售 ${option.availableQuantity} 件`
                    : "目前售完"}
                </p>
                <p className="mt-2 text-sm">
                  送倉 <SkuPrice sku={option} mode="WAREHOUSE" />
                  ／ 直送 <SkuPrice sku={option} mode="DIRECT_TW" />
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
            id={`${prefix}-delivery`}
            value={mode}
            onChange={value => {
              setMode(value);
              setAdded(false);
            }}
            disabled={busy || add.isPending || select.isPending}
          />
          <div className="mall-price-box">
            <p className="text-sm">
              {mode === "WAREHOUSE" ? "送倉單價" : "直送台灣單價"}
            </p>
            <p className="mall-price mt-1 text-3xl font-bold">
              <SkuPrice sku={sku} mode={mode} />
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${prefix}-quantity`}>
              購買數量（可售 {sku.availableQuantity} 件）
            </Label>
            <Input
              id={`${prefix}-quantity`}
              type="number"
              inputMode="numeric"
              min={1}
              max={Math.min(10000, sku.availableQuantity)}
              value={quantity}
              onChange={e => {
                setQuantity(e.target.value);
                setAdded(false);
              }}
              disabled={busy || add.isPending || select.isPending}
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
      <FeeNotice />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          無法確認登入狀態，請重新整理。
        </p>
      )}
    </div>
  );
  const actionLabel = (action: PurchaseIntent) =>
    busy
      ? "處理中…"
      : !sku
        ? "請先選擇規格"
        : !user
          ? "登入後購買"
          : action === "buy"
            ? "立即購買"
            : "加入購物車";
  return (
    <div className="mall-with-bottom-bar space-y-5">
      <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section aria-label="商品圖片" className="space-y-3">
          <button
            type="button"
            className="mall-image-opener"
            disabled={!gallery.length}
            aria-haspopup="dialog"
            aria-label="放大查看商品圖片"
            onClick={() => setLightbox(true)}
          >
            <Photo
              url={gallery[galleryIndex] ?? gallery[0]}
              alt={product.name}
              className="aspect-square rounded-2xl border bg-card"
            />
          </button>
          {!!gallery.length && (
            <p className="text-xs text-muted-foreground">
              點圖放大，可用按鈕縮放 1–4 倍。
            </p>
          )}
          {gallery.length > 1 && (
            <div className="grid grid-cols-5 gap-2">
              {gallery.map((url, index) => (
                <button
                  key={`${url}-${index}`}
                  type="button"
                  aria-label={`查看商品圖片 ${index + 1}`}
                  aria-pressed={galleryIndex === index}
                  onClick={() => setGalleryIndex(index)}
                  className={`overflow-hidden rounded-xl border-2 focus-visible:ring-2 focus-visible:ring-ring ${galleryIndex === index ? "border-ring" : "border-transparent"}`}
                >
                  <Photo url={url} alt={`${product.name} 圖片 ${index + 1}`} />
                </button>
              ))}
            </div>
          )}
        </section>
        <section className={`${panelClass} space-y-4`}>
          <p className="text-sm text-muted-foreground">
            小跑豬自營 · 指定倉：{product.warehouse.name}
          </p>
          <h2 className="text-2xl font-bold leading-relaxed">{product.name}</h2>
          <div className="mall-price-box">
            <p className="text-sm">
              {mode === "WAREHOUSE" ? "送倉價" : "直送台灣價"}
              {!sku && "・各規格價格不同"}
            </p>
            <p className="mall-price mt-1 text-3xl font-extrabold">
              {sku ? (
                <SkuPrice sku={sku} mode={mode} />
              ) : (
                <StartingPrice product={product} mode={mode} />
              )}
            </p>
          </div>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={e => openOptions("cart", e.currentTarget)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border bg-secondary px-4 py-3 text-left"
          >
            <span className="text-sm">
              {sku ? `${skuText(sku)} · ${quantity} 件` : "選擇規格與配送方式"}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0" />
          </button>
          <div className="mall-product-desktop-options space-y-4">
            {options("desktop")}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="h-12 text-base"
                disabled={cannotPurchase}
                onClick={() => void purchase("cart")}
              >
                {actionLabel("cart")}
              </Button>
              <Button
                className="h-12 text-base"
                disabled={cannotPurchase}
                onClick={() => void purchase("buy")}
              >
                {actionLabel("buy")}
              </Button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            全額銀行轉帳 · 訂單成立後由客服人工核款。
          </p>
          {added && (
            <Button asChild variant="outline" className="h-12 w-full">
              <Link href="/mall/cart">已加入・前往購物車</Link>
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
        {youtube && (
          <a
            href={youtube}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center text-primary underline"
          >
            在 YouTube 外部觀看商品影片
          </a>
        )}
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
      <div
        className="mall-buy-bar mall-product-mobile-buy"
        aria-label="商品購買操作"
      >
        <Link href="/mall/cart" className="mall-cart-shortcut">
          <ShoppingCart className="mx-auto h-5 w-5" />
          購物車
        </Link>
        <div className="mall-buy-actions">
          <Button
            variant="outline"
            className="h-12"
            disabled={
              busy ||
              loading ||
              !!error ||
              !product.isActive ||
              !skus.some(s => s.availableQuantity > 0)
            }
            onClick={e => openOptions("cart", e.currentTarget)}
          >
            加入購物車
          </Button>
          <Button
            className="h-12"
            disabled={
              busy ||
              loading ||
              !!error ||
              !product.isActive ||
              !skus.some(s => s.availableQuantity > 0)
            }
            onClick={e => openOptions("buy", e.currentTarget)}
          >
            立即購買
          </Button>
        </div>
      </div>
      <Dialog
        open={sheet}
        onOpenChange={open => {
          if (!busy && !add.isPending && !select.isPending) setSheet(open);
        }}
      >
        <DialogContent
          className="mall-theme mall-sku-sheet"
          onCloseAutoFocus={e => {
            e.preventDefault();
            opener.current?.focus();
          }}
        >
          <DialogHeader className="mall-sheet-header">
            <DialogTitle>選擇商品規格</DialogTitle>
            <DialogDescription>
              {product.name} ·{" "}
              {intent === "buy" ? "確認規格後前往結帳" : "確認規格後加入購物車"}
            </DialogDescription>
          </DialogHeader>
          <div className="mall-sheet-scroll">{options("sheet")}</div>
          <div className="mall-sheet-footer space-y-2">
            {intent === "buy" && (
              <p className="text-xs text-muted-foreground">
                本次僅結帳此規格；購物車已有同規格會合併數量，請在結帳頁核對。
              </p>
            )}
            <Button
              className="h-12 w-full text-base"
              disabled={cannotPurchase}
              onClick={() => void purchase(intent)}
            >
              {actionLabel(intent)}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {lightbox && (
        <ImageLightbox
          images={gallery}
          index={galleryIndex}
          alt={product.name}
          onIndex={setGalleryIndex}
          onClose={() => setLightbox(false)}
        />
      )}
    </div>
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
