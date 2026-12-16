import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { useEffect, useState, type ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { RecoverableSection } from "@/components/RecoverableSection";
import { imageDelivery, imageDeliveryFallback, type ImageDeliveryTier ,} from "@/lib/imageDelivery";
import { getWebSession, subscribeWebSession, isCurrentWebSession ,} from "@/lib/v402W0/session";
import { expectedCartLine } from "./useCartChanges";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  ArrowLeft,
  ClipboardList,
  ImageIcon,
  Loader2,
  ShoppingCart,
  Truck,
  Warehouse,
} from "lucide-react";
import type { DeliveryMode, MallCartItemDTO, MallInputs } from "@shared/mall";
import {
  deliveryLabel,
  imageUrl,
  money,
  quantityValue,
  saleText,
  skuText,
} from "./helpers";
import { Price, skuPricing } from "./v397";
import "./mall.css";

const LOGO =
  "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png";
export const panelClass = "mall-panel";
export function MallShell({
  title,
  children,
  back = "/mall",
  wide = false,
}: {
  title: string;
  children: ReactNode;
  back?: string;
  wide?: boolean;
}) {
  const { user, loading } = useAuth();
  const [location] = useLocation();
  const isStore = location === "/mall";
  return (
    <div className="mall-theme min-h-screen">
      <header className="mall-header sticky top-0 z-30">
        <div className="mall-header-row">
          <Link
            href="/mall"
            className="mall-brand"
            aria-label="小跑豬採購商城首頁"
          >
            <img src={LOGO} alt="小跑豬" className="h-9 w-auto" />
            <span>
              小跑豬<small>採購商城</small>
            </span>
          </Link>
          <nav aria-label="商城導覽" className="mall-nav">
            <Link
              href="/mall"
              className="mall-nav-link"
              aria-current={isStore ? "page" : undefined}
            >
              逛商城
            </Link>
            <Link
              href="/mall/cart"
              className="mall-nav-link"
              aria-current={location === "/mall/cart" ? "page" : undefined}
            >
              <ShoppingCart className="h-4 w-4" />
              購物車
            </Link>
            <Link
              href="/mall/orders"
              className="mall-nav-link"
              aria-current={
                location.startsWith("/mall/orders") ? "page" : undefined
              }
            >
              <ClipboardList className="h-4 w-4" />
              我的訂單
            </Link>
            <Link href="/mall/wishlist" className="mall-nav-link" aria-current={location === "/mall/wishlist" ? "page" : undefined}>願望清單</Link>
            {!loading && (
              <Link
                href={user ? "/dashboard" : getLoginUrl(location)}
                className="mall-nav-link mall-member-link"
              >
                {user ? "會員中心" : "會員登入"}
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main
        className={`mall-main mx-auto ${wide ? "max-w-7xl" : "max-w-5xl"} space-y-5 px-4 sm:px-6`}
      >
        <div className="mall-page-heading">
          {!isStore && (
            <Link
              href={back}
              className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-primary"
            >
              <ArrowLeft className="h-4 w-4" />
              {back === "/mall/orders"
                ? "我的訂單"
                : back === "/mall/cart"
                  ? "購物車"
                  : "商城"}
            </Link>
          )}
          <h1 className="font-bold">{title}</h1>
          {isStore && (
            <Link
              href="/"
              className="ml-auto inline-flex min-h-11 items-center text-sm text-muted-foreground"
            >
              物流首頁 →
            </Link>
          )}
        </div>
        {children}
      </main>
      <footer className="border-t px-4 py-6 text-center text-sm text-muted-foreground">
        小跑豬採購商城
      </footer>
    </div>
  );
}
export function Loading({ text = "載入中，請稍候…" }: { text?: string }) {
  return (
    <div
      role="status"
      className="flex min-h-40 items-center justify-center gap-3 text-muted-foreground"
    >
      <Loader2 className="h-5 w-5 animate-spin text-primary" />
      {text}
    </div>
  );
}
export function Notice({
  children,
  warning = false,
}: {
  children: ReactNode;
  warning?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 text-sm leading-relaxed ${warning ? "border-warning/30 bg-warning/10 text-warning-foreground" : "border-primary/15 bg-primary/5 text-foreground"}`}
    >
      {children}
    </div>
  );
}
export function ErrorState({
  retry,
  text = "目前無法載入，請稍後再試。",
}: {
  retry: () => void;
  text?: string;
}) {
  return (
    <RecoverableSection phase="initial" hasConfirmedData={false} failureKind="unavailable" onRetryRead={retry} resourceLabel="商城資料"><p>{text}</p></RecoverableSection>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="space-y-4 py-12 text-center">
        <ShoppingCart className="mx-auto h-10 w-10 text-primary/60" />
        <p className="font-semibold">{title}</p>
        {children}
      </CardContent>
    </Card>
  );
}
/** Protected queries mount only after old mall account caches are removed. */
export function MallAccountGate({ children }: { children: ReactNode }) {
  const { user, loading, error, refresh } = useAuth();
  const session = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const client = useQueryClient();
  const [readyOwner, setReadyOwner] = useState<string | null>(null);
  const [location] = useLocation();
  useEffect(() => {
    let current = true;
    const owner = user?.id;
    setReadyOwner(null);
    const isPrivate = (key: readonly unknown[]) =>
      Array.isArray(key[0]) &&
      key[0][0] === "mall" &&
      ["cart", "orders", "order", "paymentInfo", "wishlist"].includes(String(key[0][1]));
    void client
      .cancelQueries({ predicate: q => isPrivate(q.queryKey) })
      .then(() => {
        if (!current) return;
        client.removeQueries({ predicate: q => isPrivate(q.queryKey) });
        if (owner && session.accountId === owner) setReadyOwner(`${owner}:${session.epoch}`);
      });
    return () => {
      current = false;
    };
  }, [user?.id, session.epoch, client]);
  if (loading) return <Loading text="確認會員資料中…" />;
  if (error)
    return (
      <ErrorState
        text="無法確認登入狀態，請重試。"
        retry={() => void refresh()}
      />
    );
  if (!user)
    return (
      <Empty title="登入後即可查看購物車與訂單">
        <Button asChild className="min-h-11">
          <Link href={getLoginUrl(location)}>前往會員登入</Link>
        </Button>
      </Empty>
    );
  if (session.accountId !== user.id || readyOwner !== `${user.id}:${session.epoch}`) return <Loading />;
  return <div key={`${user.id}:${session.epoch}`}>{children}</div>;
}
export function ShopUnavailable() {
  return (
    <Empty title="商城目前暫未開放購物">
      <p className="text-muted-foreground"><UiText id="copy.e70992b6cf39e0d8daa6" fallback={"既有訂單仍可查看、轉帳及處理。"} /></p>
      <Button asChild variant="outline" className="min-h-11">
        <Link href="/mall/orders">查看我的訂單</Link>
      </Button>
    </Empty>
  );
}
export function FeeNotice() {
  return (
    <aside aria-label="配送費用包含範圍" className="mall-fees">
      <div className="mall-fees-grid">
        <p className="flex items-start gap-2">
          <Warehouse className="mt-1 h-4 w-4 shrink-0 text-primary" />
          <span>
            <strong>送倉價｜後續集運另計</strong><UiText id="copy.4f2316c4cc993bd3d0b9" fallback={"含商品及工廠到倉運費，台灣集運另計。"} /></span>
        </p>
        <p className="flex items-start gap-2">
          <Truck className="mt-1 h-4 w-4 shrink-0 text-primary" />
          <span>
            <strong><UiText id="copy.d81bba995ef2acc4eb6c" fallback={"直送台灣價｜加值服務需確認"} /></strong><UiText id="copy.1702a3bc3830f4782429" fallback={"含商品及台灣端物流；偏遠、上樓、組裝費需客服確認，同意報價並完成所需補款核准後安排配送。"} /></span>
        </p>
      </div>
    </aside>
  );
}
export function Photo({
  url,
  alt,
  className = "aspect-square rounded-xl",
  tier = "preview",
  allowedClouds = [],
  interactive = true,
  retryToken = 0,
}: {
  url?: string | null;
  alt: string;
  className?: string;
  tier?: ImageDeliveryTier;
  allowedClouds?: readonly string[];
  interactive?: boolean;
  retryToken?: number;
}) {
  const session = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const src = imageUrl(url);
  const delivery = imageDelivery(src ?? "", tier, allowedClouds);
  const key = `${session.epoch}:${src}:${tier}:${retryToken}`;
  const [state, setState] = useState({key, fallback:false, failed:false, retry:0,});
  const current = state.key === key ? state : {key, fallback:false, failed:false, retry:0};
  const visible = current.fallback ? (imageDeliveryFallback(delivery, delivery.deliveryUrl) ?? delivery.sourceUrl ): delivery.deliveryUrl;
  return src && !current.failed ? (
    <img
      key={`${key}:${current.retry}:${current.fallback}`}
      src={visible}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={`mall-photo w-full object-contain ${className}`}
      onError={() => {if(getWebSession().epoch!==session.epoch)return;setState(old=>old.key===key&&old.fallback!==current.fallback?old:{...current,fallback:delivery.derived&&!current.fallback,failed:!delivery.derived||current.fallback,});}}
    />
  ) : (
    <div
      className={`mall-photo flex w-full items-center justify-center text-muted-foreground ${className}`}
      role="img"
      aria-label={`${alt}：暫無圖片`}
    >
      <ImageIcon className="h-10 w-10" />
      {src && interactive && (<Button type="button" variant="ghost" onClick={e=>{e.stopPropagation();if(isCurrentWebSession(session))setState({...current,fallback:false,failed:false,retry:current.retry+1,});}}>重新載入照片</Button>)}
    </div>
  );
}
export function DeliveryPicker({
  value,
  onChange,
  disabled = false,
  id = "delivery",
}: {
  value: DeliveryMode;
  onChange: (mode: DeliveryMode) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>配送方式</Label>
      <select
        id={id}
        value={value}
        onChange={e =>
          onChange(e.target.value === "DIRECT_TW" ? "DIRECT_TW" : "WAREHOUSE")
        }
        disabled={disabled}
        className="h-12 w-full rounded-xl border border-input bg-background px-3 text-base focus:ring-2 focus:ring-primary"
      >
        <option value="WAREHOUSE">{deliveryLabel.WAREHOUSE}</option>
        <option value="DIRECT_TW">{deliveryLabel.DIRECT_TW}</option>
      </select>
    </div>
  );
}
export function CartLine({
  item,
  disabled,
  update,
  remove,
}: {
  item: MallCartItemDTO;
  disabled: boolean;
  update: (input: MallInputs["updateCart"]) => Promise<void>;
  remove: (id: number) => void;
}) {
  const [quantity, setQuantity] = useState(String(item.quantity));
  useEffect(() => setQuantity(String(item.quantity)), [item.quantity]);
  const next = quantityValue(quantity, item.sku.availableQuantity);
  return (
    <article className={panelClass}>
      <div className="flex items-start gap-3 sm:gap-5">
        <input
          aria-label={`選擇 ${item.product.name} ${skuText(item.sku)}`}
          type="checkbox"
          className="mt-2 h-5 w-5 accent-primary"
          checked={item.selected}
          disabled={disabled || (!item.available && !item.selected)}
          onChange={e =>
            void update({ id: item.id, selected: e.target.checked, expectedLine: expectedCartLine(item) ,})
          }
        />
        <div className="w-20 shrink-0 sm:w-28">
          <Photo
            url={item.sku.imageUrl || item.product.imageUrls[0]}
            alt={item.product.name}
          />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <Link
            href={`/mall/product/${item.productId}?cartItem=${item.id}`}
            className="font-semibold hover:text-primary"
          >
            {item.product.name}
          </Link>
          <p className="text-sm text-muted-foreground">{skuText(item.sku)}</p>
          <p className="text-sm text-primary">{saleText(item.sku)}</p>
          <p className="text-sm">指定倉庫：<WarehouseMark warehouse={item.warehouse} /></p>
          <p className="mall-price font-semibold">
            單價{" "}
            <Price
              amount={item.currentPrice}
              pricing={skuPricing(item.sku, item.deliveryMode)}
            />
          </p>
        </div>
      </div>
      {!item.available && (
        <p role="status" className="mt-3 text-sm text-destructive"><UiText id="copy.2af9eb9bc41ef43cb5fe" fallback={"此品項目前無法結帳，請調整數量或移除。"} /></p>
      )}
      <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_160px_auto]">
        <DeliveryPicker
          id={`mode-${item.id}`}
          value={item.deliveryMode}
          disabled={disabled}
          onChange={deliveryMode => void update({ id: item.id, deliveryMode, expectedLine: expectedCartLine(item) ,})}
        />
        <div className="space-y-2">
          <Label htmlFor={`qty-${item.id}`}>數量</Label>
          <div className="flex gap-2">
            <Input
              id={`qty-${item.id}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={Math.min(10000, item.sku.availableQuantity)}
              value={quantity}
              disabled={disabled}
              onChange={e => setQuantity(e.target.value)}
              className="h-12"
            />
            <Button
              variant="outline"
              className="h-12"
              disabled={disabled || next === null || next === item.quantity}
              onClick={() => {
                if (next !== null) void update({ id: item.id, quantity: next, expectedLine: expectedCartLine(item) ,});
              }}
            >
              更新
            </Button>
          </div>
          {next === null && (
            <p className="text-sm text-destructive"><UiText id="copy.683e167ad76bbb87a0e8" fallback={"請輸入可售範圍內的整數。"} /></p>
          )}
        </div>
        <Button
          variant="ghost"
          className="h-12 text-destructive"
          disabled={disabled}
          onClick={() => remove(item.id)}
        >
          移除
        </Button>
      </div>
      <p className="mall-price mt-4 text-right font-semibold">
        小計 {money(item.lineTotal)}
      </p>
    </article>
  );
}
export function Pager({
  page,
  hasMore,
  busy,
  onPage,
}: {
  page: number;
  hasMore: boolean;
  busy?: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <nav aria-label="分頁" className="flex items-center justify-center gap-4">
      <Button
        variant="outline"
        className="min-h-11"
        disabled={busy || page <= 1}
        onClick={() => onPage(page - 1)}
      >
        上一頁
      </Button>
      <span>第 {page} 頁</span>
      <Button
        variant="outline"
        className="min-h-11"
        disabled={busy || !hasMore}
        onClick={() => onPage(page + 1)}
      >
        下一頁
      </Button>
    </nav>
  );
}
