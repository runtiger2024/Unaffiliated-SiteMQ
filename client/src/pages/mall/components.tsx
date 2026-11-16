import { useEffect, useState, type ReactNode } from "react";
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

const LOGO =
  "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png";
export const panelClass =
  "rounded-2xl border border-border bg-card text-card-foreground p-5 shadow-sm sm:p-6";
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
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-card/95 text-card-foreground backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <img src={LOGO} alt="小跑豬" className="h-9 w-auto" />
            <span>
              小跑豬
              <span className="ml-2 hidden text-sm font-normal text-muted-foreground sm:inline">
                採購商城
              </span>
            </span>
          </Link>
          <nav
            aria-label="商城導覽"
            className="flex flex-wrap items-center gap-1 text-sm"
          >
            <Link
              href="/mall"
              className="rounded-lg px-3 py-3 font-medium hover:bg-primary/5 hover:text-primary"
              aria-current={location === "/mall" ? "page" : undefined}
            >
              逛商城
            </Link>
            <Link
              href="/mall/cart"
              className="flex items-center gap-1 rounded-lg px-3 py-3 hover:bg-primary/5 hover:text-primary"
            >
              <ShoppingCart className="h-4 w-4" />
              購物車
            </Link>
            <Link
              href="/mall/orders"
              className="flex items-center gap-1 rounded-lg px-3 py-3 hover:bg-primary/5 hover:text-primary"
            >
              <ClipboardList className="h-4 w-4" />
              訂單
            </Link>
            {!loading && (
              <Link
                href={user ? "/dashboard" : getLoginUrl(location)}
                className="rounded-lg bg-primary px-3 py-2.5 font-medium text-primary-foreground"
              >
                {user ? "會員中心" : "會員登入"}
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main
        className={`mx-auto ${wide ? "max-w-7xl" : "max-w-5xl"} space-y-6 px-4 py-6 pb-16 sm:px-6 sm:py-8`}
      >
        <div>
          <Link
            href={back}
            className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            {back === "/mall/orders"
              ? "返回我的訂單"
              : back === "/mall/cart"
                ? "返回購物車"
                : "返回商城"}
          </Link>
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        </div>
        {children}
      </main>
      <footer className="border-t px-4 py-6 text-center text-sm text-muted-foreground">
        小跑豬採購商城・新台幣銀行轉帳・客服人工核款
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
    <div role="alert" className={panelClass}>
      <p className="mb-3">{text}</p>
      <Button variant="outline" className="min-h-11" onClick={retry}>
        重新載入
      </Button>
    </div>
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
  const client = useQueryClient();
  const [readyOwner, setReadyOwner] = useState<number | null>(null);
  const [location] = useLocation();
  useEffect(() => {
    let current = true;
    const owner = user?.id;
    setReadyOwner(null);
    const isPrivate = (key: readonly unknown[]) =>
      Array.isArray(key[0]) &&
      key[0][0] === "mall" &&
      ["cart", "orders", "order", "paymentInfo"].includes(String(key[0][1]));
    void client
      .cancelQueries({ predicate: q => isPrivate(q.queryKey) })
      .then(() => {
        if (!current) return;
        client.removeQueries({ predicate: q => isPrivate(q.queryKey) });
        if (owner) setReadyOwner(owner);
      });
    return () => {
      current = false;
    };
  }, [user?.id, client]);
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
  if (readyOwner !== user.id) return <Loading />;
  return <div key={user.id}>{children}</div>;
}
export function ShopUnavailable() {
  return (
    <Empty title="商城目前暫未開放購物">
      <p className="text-muted-foreground">既有訂單仍可查看、轉帳及處理。</p>
      <Button asChild variant="outline" className="min-h-11">
        <Link href="/mall/orders">查看我的訂單</Link>
      </Button>
    </Empty>
  );
}
export function FeeNotice() {
  return (
    <Notice>
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="flex items-start gap-2">
          <Warehouse className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <span>
            <strong>送倉價</strong>
            含商品與工廠至指定倉庫的運費，後續集運至台灣另計。
          </span>
        </p>
        <p className="flex items-start gap-2">
          <Truck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <span>
            <strong>直送台灣價</strong>
            含商品及物流；偏遠、上樓、組裝費需客服確認，報價同意與補款核准後安排配送。
          </span>
        </p>
      </div>
    </Notice>
  );
}
export function Photo({
  url,
  alt,
  className = "aspect-square rounded-xl",
}: {
  url?: string | null;
  alt: string;
  className?: string;
}) {
  const src = imageUrl(url);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={`w-full bg-muted object-contain ${className}`}
      onError={() => setFailed(true)}
    />
  ) : (
    <div
      className={`flex w-full items-center justify-center bg-muted text-muted-foreground ${className}`}
      role="img"
      aria-label={`${alt}：暫無圖片`}
    >
      <ImageIcon className="h-10 w-10" />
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
            void update({ id: item.id, selected: e.target.checked })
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
            href={`/mall/product/${item.productId}`}
            className="font-semibold hover:text-primary"
          >
            {item.product.name}
          </Link>
          <p className="text-sm text-muted-foreground">{skuText(item.sku)}</p>
          <p className="text-sm text-primary">{saleText(item.sku)}</p>
          <p className="text-sm">指定倉庫：{item.warehouse.name}</p>
          <p>單價 {money(item.currentPrice)}</p>
        </div>
      </div>
      {!item.available && (
        <p role="status" className="mt-3 text-sm text-destructive">
          此品項目前無法結帳，請調整數量或移除。
        </p>
      )}
      <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_160px_auto]">
        <DeliveryPicker
          id={`mode-${item.id}`}
          value={item.deliveryMode}
          disabled={disabled}
          onChange={deliveryMode => void update({ id: item.id, deliveryMode })}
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
                if (next !== null) void update({ id: item.id, quantity: next });
              }}
            >
              更新
            </Button>
          </div>
          {next === null && (
            <p className="text-sm text-destructive">請輸入可售範圍內的整數。</p>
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
      <p className="mt-4 text-right font-semibold">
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
