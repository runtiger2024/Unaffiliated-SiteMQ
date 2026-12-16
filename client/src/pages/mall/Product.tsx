import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSyncExternalStore } from "react";
import { Link, useLocation, useRoute, useSearch } from "wouter";
import { getWebSession, subscribeWebSession, isCurrentWebSession ,} from "@/lib/v402W0/session";
import { SkuVisual, DeliveryCostComparison } from "./WMFeatures";
import { useWMRead } from "./useWMRead";
import { loadShoppingContext, saveShoppingContext } from "./WMContinuity";
import { readWishlistEntry } from "./Wishlist";
import { expectedCartLine } from "./useCartChanges";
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
import type { DeliveryMode, MallProductDTO, MallSkuDTO } from "@shared/mall";
import { cartOperationIdentitySchema, matchesCartOperationReceipt, type MallCartOperationIdentity } from "@shared/mall";
import { matchesV414OperationRejection } from "@shared/v414OperationRejection";
import { loadDirectReceiptIndex, saveOperationIndex, clearDirectReceiptIndex } from "@/lib/operationFeedback";
import { readDirectReceipt, sameReceiptLookup } from "@/lib/v402W0/receiptLookup";
import { canonicalYouTubeUrl } from "@shared/mallV397Media";
import { ImageLightbox, SkuPrice, StartingPrice } from "./v397";
import { warehouseAddressForMember } from "@shared/memberWarehouseShare";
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

const cartPendingKey = (actorId: number) => `runpiggy_v414_cart_pending:${actorId}`;
const cartBuyKey = (actorId: number, productId: number) => `runpiggy_v414_cart_buy:${actorId}:${productId}`;
type CartStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const cartLookup = ({ actorId: _actorId, ...lookup }: MallCartOperationIdentity) => lookup;
function finishCartIndex(identity: MallCartOperationIdentity) {
  return clearDirectReceiptIndex(identity.actorId, cartLookup(identity)) && removePendingCart(window.localStorage, identity);
}
/** No TTL and no form/credentials: unreadable or expired legacy evidence never means unsent. */
export function loadPendingCart(storage: CartStorage, actorId: number): MallCartOperationIdentity | null {
  const raw = storage.getItem(cartPendingKey(actorId));
  if (raw === null) return null;
  const value = cartOperationIdentitySchema.parse(JSON.parse(raw));
  if (value.actorId !== actorId) throw new Error("原操作帳號不一致");
  return value;
}
export function savePendingCart(storage: CartStorage, identity: MallCartOperationIdentity): boolean {
  const value = cartOperationIdentitySchema.parse(identity);
  const old = loadPendingCart(storage, identity.actorId);
  if (old && JSON.stringify(old) !== JSON.stringify(value)) return false;
  storage.setItem(cartPendingKey(identity.actorId), JSON.stringify(value));
  return JSON.stringify(loadPendingCart(storage, identity.actorId)) === JSON.stringify(value);
}
export function removePendingCart(storage: CartStorage, identity: MallCartOperationIdentity): boolean {
  const old = loadPendingCart(storage, identity.actorId);
  if (!old || JSON.stringify(old) !== JSON.stringify(identity)) return false;
  storage.removeItem(cartPendingKey(identity.actorId));
  return loadPendingCart(storage, identity.actorId) === null;
}
function loadBuyBarrier(storage: CartStorage, actorId: number, productId: number): MallCartOperationIdentity | null {
  const raw = storage.getItem(cartBuyKey(actorId, productId));
  if (raw === null) return null;
  const value = cartOperationIdentitySchema.parse(JSON.parse(raw));
  if (value.actorId !== actorId || value.kind === "mall_cart_remove") throw new Error("原購買階段識別不一致");
  return value;
}
function saveBuyBarrier(storage: CartStorage, identity: MallCartOperationIdentity, productId: number) {
  const old = loadBuyBarrier(storage, identity.actorId, productId);
  if (old && JSON.stringify(old) !== JSON.stringify(identity)) throw new Error("已有原購買階段");
  storage.setItem(cartBuyKey(identity.actorId, productId), JSON.stringify(identity));
  if (JSON.stringify(loadBuyBarrier(storage, identity.actorId, productId)) !== JSON.stringify(identity)) throw new Error("無法安全保存原購買階段");
}
type PurchaseIntent = "cart" | "buy";
export function ProductOptions({ product }: { product: MallProductDTO }) {
  const { user, loading, error } = useAuth();
  const scope = getWebSession();
  const search = useSearch();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const campaignParams=new URLSearchParams(search);
  const campaignId=campaignParams.get("campaign");
  const campaignMode=product.skus.flatMap(s=>(s.campaignModes??[]).map(c=>({...c,skuId:s.id}))).find(c=>c.campaignId===campaignId&&c.skuId===Number(campaignParams.get("sku")));
  const skus = product.skus.filter(s => s.isActive&&(!campaignId||s.id===campaignMode?.skuId));
  const [initial] = useState(() => loadShoppingContext(product.id));
  const [skuId, setSkuId] = useState<number | null>(campaignMode?.skuId ?? initial?.skuId ?? null);
  const [previousSku, setPreviousSku] = useState<MallSkuDTO | null>(null);
  const [mode, setMode] = useState<DeliveryMode>(initial?.deliveryMode ?? "WAREHOUSE");
  const [quantity, setQuantity] = useState(campaignId?"1":initial?.quantity ?? "1");
  const [selectedModeExplicit, setSelectedModeExplicit] = useState(false);
  const [selectedSkuExplicit, setSelectedSkuExplicit] = useState(false);
  const [savePreferences, setSavePreferences] = useState(false);
  const [writeUnknown, setWriteUnknown] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [pendingCart, setPendingCart] = useState<MallCartOperationIdentity | null>(null);
  const [buyBarrier, setBuyBarrier] = useState<MallCartOperationIdentity | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryError, setRecoveryError] = useState(false);
  const [purchaseConfirmed, setPurchaseConfirmed] = useState(false);
  const alive = useRef(true);
  const generation = useRef(0);
  useEffect(() => {
    alive.current = true;
    const turn = ++generation.current;
    setRecoveryReady(false);
    try {
      if (user && isCurrentWebSession(scope)) {
        let pending = loadPendingCart(window.localStorage, user.id);
        for (const kind of ["mall_cart_add", "mall_cart_update", "mall_cart_remove"] as const) {
          const indexed = loadDirectReceiptIndex(user.id, kind);
          if (indexed) {
            const original = cartOperationIdentitySchema.parse({ ...indexed, actorId: user.id });
            if (pending && JSON.stringify(pending) !== JSON.stringify(original)) throw new Error("多筆原購物車操作待核對");
            if (!savePendingCart(window.localStorage, original)) throw new Error("原操作索引未能保留");
            pending = original;
          }
        }
        setPendingCart(pending);
        const barrier = loadBuyBarrier(window.localStorage, user.id, product.id);
        setBuyBarrier(barrier);
        if (barrier) setFeedback("已有上次購買的紀錄，請先確認結果或到購物車繼續；不會再次加入商品。");
      }
      setRecoveryError(false);
      setRecoveryReady(true);
    } catch { setRecoveryError(true); }
    return () => { alive.current = false; if (generation.current === turn) ++generation.current; };
  }, [user?.id, scope.epoch]);
  const queryParams = new URLSearchParams(search);
  const rawCartItems = queryParams.getAll("cartItem");
  const cartItemId = rawCartItems.length === 1 ? routeId(rawCartItems[0]) : null;
  const invalidCartContext = rawCartItems.length > 0 && cartItemId === null;
  const contextRead = useWMRead(JSON.stringify(["cart-context", product.id, cartItemId]), () => utils.client.mall.cart.query({cartItemIds:[cartItemId!]}), cartItemId !== null && !!user);
  const wishlistRead = useWMRead(JSON.stringify(["wishlist-entry", product.id]), () => readWishlistEntry(utils.client, product.id), !!user);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    const line = contextRead.data?.items.find(i => i.id === cartItemId && i.productId === product.id);
    if (cartItemId) {
      if (!line) return;
      setSkuId(line.skuId); setMode(line.deliveryMode); setQuantity(String(line.quantity)); restored.current = true;
    } else if (queryParams.get("origin") === "wishlist" && wishlistRead.data !== undefined) {
      const item = wishlistRead.data;
      if (item?.preferredSkuId && skus.some(s=>s.id===item.preferredSkuId)) setSkuId(item.preferredSkuId);
      else if (item?.preferredSkuId || item?.savedSkuCode) setFeedback("原收藏規格已失效，請重新選擇。");
      if (item?.preferredDeliveryMode) setMode(item.preferredDeliveryMode);
      else setFeedback(old=>old || "收藏尚未選擇配送，請明確選擇配送方式。");
      restored.current = true;
    }
  }, [contextRead.data, wishlistRead.data, product.id, cartItemId]);
  const saveWishlist = trpc.mall.saveWishlist.useMutation();
  const updateWishlist = trpc.mall.updateWishlist.useMutation();
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [photoRetry, setPhotoRetry] = useState(0);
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
    !recoveryReady || recoveryError || !!pendingCart || !!buyBarrier || purchaseConfirmed ||
    writeUnknown || !!wishlistRead.error || wishlistRead.pending || invalidCartContext ||
    (queryParams.get("origin") === "wishlist" && (!restored.current || (wishlistRead.data?.preferredDeliveryMode === null && !selectedModeExplicit))) ||
    (!!cartItemId && (!contextRead.data?.items.some(i=>i.id===cartItemId && i.productId===product.id) || !!contextRead.error)) ||
    !sku ||
    qty === null ||
    !product.isActive;
  const purchase = async (action: PurchaseIntent) => {
    if (cannotPurchase || lock.current || !sku || !qty || (campaignId&&(!campaignMode||qty!==1))) return;
    if (!user) {
      navigate(getLoginUrl(`/mall/product/${product.id}`));
      return;
    }
    lock.current = true;
    setBusy(true);
    const actingOwner = user.id;
    const turn = generation.current;
    const current = () => alive.current && generation.current === turn && owner.current === actingOwner && isCurrentWebSession(scope);
    let confirmed = false;
    let dispatched = false;
    let identity: MallCartOperationIdentity | null = null;
    const prepare = (kind: MallCartOperationIdentity["kind"], subjectId: number) => {
      if (!current()) return null;
      const action = kind === "mall_cart_add" ? "add" : "update";
      const next = cartOperationIdentitySchema.parse({ actorId: actingOwner, action: "COMMITTED", kind, subjectId, key: `v414_${action}_${subjectId}_${crypto.randomUUID()}` });
      if (!savePendingCart(window.localStorage, next) || !current()) return null;
      identity = next; setPendingCart(next);
      if (!saveOperationIndex(actingOwner, cartLookup(next)) || !current()) throw new Error("原操作共用索引無法保存");
      const saved = loadDirectReceiptIndex(actingOwner, kind, subjectId);
      if (!saved || !sameReceiptLookup(saved, cartLookup(next))) throw new Error("原操作共用索引未確認");
      return next;
    };
    try {
      if (!current()) return;
      const contextLine = contextRead.data?.items.find(i=>i.id===cartItemId && i.productId===product.id);
      const first = prepare(contextLine ? "mall_cart_update" : "mall_cart_add", contextLine?.id ?? sku.id);
      if (!first || !current()) { if (current()) setFeedback("無法安全保存原操作，尚未送出；請查看購物車。"); return; }
      if (action === "buy") { saveBuyBarrier(window.localStorage, first, product.id); setBuyBarrier(first); }
      dispatched = true;
      const cart = contextLine ? await select.mutateAsync({id:contextLine.id,skuId:sku.id,quantity:qty,deliveryMode:mode,expectedLine:expectedCartLine(contextLine),operationKey:first.key,}) : await add.mutateAsync({
        skuId: sku.id,
        quantity: qty,
        deliveryMode: mode,
        operationKey: first.key,
      });
      if (!current()) return;
      if (!matchesCartOperationReceipt(cart?.operation, first)) throw new Error("未確認原購物車操作");
      confirmed = true;
      setPurchaseConfirmed(true);
      setAdded(true);
      setFeedback(contextLine ? "此購物車品項已更新；結帳資格需另行確認。" : "已加入購物車；結帳資格需另行確認。");
      if (action === "buy") {
        // The original add/update is complete. Even a cold selected/not-sent/nav failure
        // must continue from cart, not create a fresh cumulative add on this page.
        saveBuyBarrier(window.localStorage, first, product.id);
        setBuyBarrier(first);
      }
      if (!finishCartIndex(first)) throw new Error("原操作已確認，恢復紀錄暫時無法清理；請勿重複加入。");
      setPendingCart(null);
      utils.mall.cart.setData(undefined, cart);
      saveShoppingContext({productId:product.id,skuId:sku.id,deliveryMode:mode,quantity:String(qty),cartItemId:contextLine?.id,returnTarget:"cart",});
      if (action === "buy") {
        const line = cart.items.find(
          item => item.id === cart.operation!.resourceIds[0]
        );
        if (!line?.available) { setFeedback("原購物車操作已確認，但此品項目前無法結帳；請至購物車確認，勿重複加入。"); return; }
        if (!line.selected) {
          dispatched = false;
          const second = prepare("mall_cart_update", line.id);
          if (!second || !current()) { if (current()) setFeedback("已加入購物車，但尚未送出結帳勾選；請至購物車確認，勿重複加入。"); return; }
          dispatched = true;
          const selected = await select.mutateAsync({
            id: line.id,
            selected: true,
            expectedLine: expectedCartLine(line),
            operationKey: second.key,
          });
          if (!current()) return;
          if (!matchesCartOperationReceipt(selected?.operation, second)) throw new Error("已加入購物車，但結帳勾選結果尚未確認");
          if (!finishCartIndex(second)) throw new Error("結帳勾選已確認，恢復紀錄暫時無法清理");
          setPendingCart(null);
          utils.mall.cart.setData(undefined, selected);
          if (!selected.items.some(item => item.id === line.id && item.available && item.selected)) { setFeedback("購物車操作已確認，但最新品項尚不能結帳；請至購物車確認。"); return; }
        }
        setSheet(false);
        navigate(`/mall/checkout?item=${line.id}${campaignMode?`&campaign=${encodeURIComponent(campaignMode.campaignId)}&revision=${campaignMode.revision}&terms=${encodeURIComponent(campaignMode.termsVersion)}`:""}`);
      } else {
        setSheet(false);
        toast.success(contextLine ? "此購物車品項已更新" : "已加入購物車");
      }
    } catch (e) {
      if (!current()) return;
      // A generic HTTP/tRPC error cannot prove zero writes. Confirmed stage one never regresses.
      const rejection = (e as { data?: { operationRejection?: unknown } })?.data?.operationRejection;
      if (dispatched && identity && matchesV414OperationRejection(rejection, identity)) {
        try {
          if (!confirmed && action === "buy") {
            const barrier = loadBuyBarrier(window.localStorage, actingOwner, product.id);
            if (!barrier || JSON.stringify(barrier) !== JSON.stringify(identity)) throw new Error("原購買階段不一致");
            window.localStorage.removeItem(cartBuyKey(actingOwner, product.id));
            if (loadBuyBarrier(window.localStorage, actingOwner, product.id)) throw new Error("原購買階段未清理");
            setBuyBarrier(null);
          }
          if (!finishCartIndex(identity)) throw new Error("恢復紀錄未清理");
          if (!current()) return;
          setPendingCart(null);
          setFeedback(confirmed ? "已加入購物車；結帳勾選未送出，請至購物車重新讀取並人工確認，勿重複加入。" : "此操作已確認未寫入；請重新讀取購物車並人工確認，不會自動重送。");
          // Re-read is not a replay. This page stays blocked until an explicit revisit.
          setPurchaseConfirmed(true);
          await utils.mall.cart.invalidate();
          return;
        } catch { if (current()) setRecoveryError(true); }
      }
      if (!dispatched) setRecoveryError(true);
      const message = confirmed ? "原購物車操作已確認，但結帳準備或畫面更新未完成；請查看購物車，勿重複加入。" : dispatched ? "原購物車操作結果尚未確認；請核對原操作，勿重複加入。" : "無法安全保存原操作，尚未送出；請查看購物車。";
      setFeedback(message); toast.error(message);
    } finally {
      if (current()) { lock.current = false; setBusy(false); }
    }
  };
  const checkOriginalCart = async () => {
    const original = pendingCart ?? buyBarrier;
    if (!user || !original || lock.current || !isCurrentWebSession(scope)) return;
    const turn = generation.current, actorId = user.id;
    const current = () => alive.current && generation.current === turn && owner.current === actorId && isCurrentWebSession(scope);
    lock.current = true; setBusy(true);
    try {
      const direct = await readDirectReceipt(cartLookup(original), actorId, request => {
        if (!current() || request.path !== "operationResults.get") throw new Error("原操作範圍已變更");
        return utils.client.operationResults.get.query(request.input);
      });
      const result = direct.state === "confirmed" ? direct.operation : null;
      if (!current()) return;
      if (!matchesCartOperationReceipt(result, original)) { setFeedback("尚未確認原操作；查無或目前購物車內容不代表未送出，請勿重複加入。"); return; }
      setPurchaseConfirmed(true); setAdded(original.kind !== "mall_cart_remove");
      setFeedback("原購物車操作已確認；目前品項與結帳資格請至購物車另行核對，勿重複加入。");
      if (pendingCart) {
        if (!finishCartIndex(original)) throw new Error("恢復紀錄未清理");
        if (current()) setPendingCart(null);
      }
    } catch { if (current()) setFeedback("暫時無法完成原操作核對或清理；保留原紀錄，請勿重複加入。"); }
    finally { if (current()) { lock.current = false; setBusy(false); } }
  };
  const saveFavorite = async () => {
    if (!user) { navigate(getLoginUrl(`/mall/product/${product.id}`)); return; }
    if (lock.current || writeUnknown || wishlistRead.pending || !!wishlistRead.error || wishlistRead.data === undefined || !isCurrentWebSession(scope)) return;
    lock.current = true; setBusy(true);
    const preferences = {preferredSkuId:savePreferences && selectedSkuExplicit ? skuId : null, preferredDeliveryMode:savePreferences && selectedModeExplicit ? mode : null,};
    try {
      const item = wishlistRead.data;
      const result = item && savePreferences ? await updateWishlist.mutateAsync({id:item.id,...preferences}) : await saveWishlist.mutateAsync({productId:product.id,...(item ? {} : preferences),});
      if (!isCurrentWebSession(scope)) return;
      if (result.productId !== product.id || !result.id) throw new Error("未確認收藏");
      setFeedback(item && savePreferences ? "收藏偏好已更新" : "已加入願望清單");
      const fresh = await wishlistRead.reload();
      if (isCurrentWebSession(scope) && fresh === null && wishlistRead.error) setFeedback("收藏已確認；資料暫時無法更新，請只重新讀取。");
    } catch { if (isCurrentWebSession(scope)) { setWriteUnknown(true); setFeedback("尚未確認收藏結果，請先查看願望清單，勿重複送出。"); } }
    finally { lock.current=false; if(isCurrentWebSession(scope))setBusy(false); }
  };
  const openOptions = (action: PurchaseIntent, target: HTMLButtonElement) => {
    if(!isCurrentWebSession(scope))return;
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
                  busy ||
                  add.isPending ||
                  select.isPending
                }
                onClick={() => {
                  setPreviousSku(sku);
                  setSkuId(option.id);
                  setSelectedSkuExplicit(true);
                  setQuantity("1");
                  setGalleryIndex(0);
                  setAdded(false);
                }}
                className={`customer-option rounded-xl border p-3 text-left disabled:cursor-not-allowed disabled:opacity-55 focus-visible:ring-2 focus-visible:ring-ring ${skuId === option.id ? "border-ring bg-secondary" : "border-border hover:border-ring"}`}
              >
                {option.imageUrl ? (<Photo interactive={false} tier="thumb" url={option.imageUrl} alt={`${skuText(option)} 專屬圖片`} className="h-16 w-16 rounded"/> ): (<p className="text-xs">此規格圖片未提供</p>)}
                {option.swatchHex && /^#[0-9A-F]{6}$/i.test(option.swatchHex) && option.color.trim() && (<span role="img" aria-label={`${option.color} 核實色票`} className="inline-block h-5 w-5 rounded border border-gray-400" style={{backgroundColor:option.swatchHex}}/>)}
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
          <SkuVisual sku={sku} previous={previousSku}/>
          <Badge variant="secondary">{saleText(sku)}</Badge>
          <DeliveryPicker
            id={`${prefix}-delivery`}
            value={mode}
            onChange={value => {
              setMode(value);
              setSelectedModeExplicit(true);
              setAdded(false);
            }}
            disabled={busy || add.isPending || select.isPending}
          />
          <div className="mall-price-box">
            <p className="text-sm">
              {mode === "WAREHOUSE" ? "送倉單價" : "直送台灣單價"}
            </p>
            <p className="mall-price mt-1 text-3xl font-bold">
              {campaignMode?<p>活動模式價格 NT${(campaignMode.priceMoneyCents/100).toLocaleString("zh-TW")}<UiText id="copy.01ecb1ebe2b1c2f486a2" fallback={"；每期跨SKU一件，結帳確認本期條款。"} /></p>:<SkuPrice sku={sku} mode={mode} />}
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
              <p className="text-sm text-destructive"><UiText id="copy.9a1ab180bdb54614232f" fallback={"請選擇可售範圍內的整數數量。"} /></p>
            )}
          </div>
        </>
      )}
      {skuId !== null && !sku && (<Notice warning><UiText id="copy.6871dd2e3a34badafa4d" fallback={"此規格目前無法選購，請重新選擇；不會自動替換其他規格。"} /></Notice>)}
      <DeliveryCostComparison sku={sku} quantity={qty} selectedMode={mode}/>
      <FeeNotice />
      {error && (
        <p role="alert" className="text-sm text-destructive"><UiText id="copy.04a0c70f78e198d6e32d" fallback={"無法確認登入狀態，請重新整理。"} /></p>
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
            <Photo interactive={false}
              retryToken={photoRetry}
              url={gallery[galleryIndex] ?? gallery[0]}
              alt={product.name}
              className="aspect-square rounded-2xl border bg-card"
            />
          </button>
          {!!gallery.length && (<Button type="button" variant="outline" onClick={()=>{if(isCurrentWebSession(scope))setPhotoRetry(value=>value+1);}}>重新載入商品圖片</Button>)}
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
                  <Photo interactive={false} url={url} alt={`${product.name} 圖片 ${index + 1}`} />
                </button>
              ))}
            </div>
          )}
        </section>
        <section className={`${panelClass} space-y-4`}>
          <p className="text-sm text-muted-foreground">
            指定倉：<WarehouseMark warehouse={product.warehouse} />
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
          <label className="customer-choice flex items-center gap-2"><input type="checkbox" checked={savePreferences} onChange={e=>setSavePreferences(e.target.checked)} disabled={busy||writeUnknown}/><UiText id="copy.2ba912b7db1d8d229757" fallback={"保存本次選擇規格／配送偏好"} /></label>
          <Button variant="outline" disabled={busy||writeUnknown||wishlistRead.pending||!!wishlistRead.error||saveWishlist.isPending||updateWishlist.isPending} onClick={()=>void saveFavorite()}>{wishlistRead.data && savePreferences ? "更新收藏偏好" : "加入願望清單"}</Button>
          {!!wishlistRead.error && (<><Notice warning><UiText id="copy.26acbc98bc2683ac86d5" fallback={"收藏資料暫時無法取得，不會自動替換偏好。"} /></Notice><Button variant="outline" onClick={()=>{if(isCurrentWebSession(scope))void wishlistRead.reload();}}>重新讀取收藏偏好</Button></>)}
          {feedback && <p role="status">{feedback}</p>}
          {invalidCartContext && (<Notice warning><UiText id="copy.669fe7895be980a6446b" fallback={"原購物車品項無效，請返回購物車。"} /></Notice>)}
          {cartItemId && !!contextRead.error && (<Notice warning><UiText id="copy.75d80795812c272169a4" fallback={"暫時無法確認原品項，請返回購物車重新整理。"} /></Notice>)}
          {writeUnknown && (<Notice warning>尚未確認操作結果；<Link href="/mall/cart">查看購物車</Link>／<Link href="/mall/wishlist">查看願望清單</Link>，請勿重複加入。</Notice>)}
          {(pendingCart || buyBarrier || recoveryError) && (<Notice warning><UiText id="copy.8cf5fd31852381d95adb" fallback={"上次購物車變更尚待確認；請勿重複加入或購買。"} />{(pendingCart || buyBarrier) && <Button variant="outline" disabled={busy} onClick={() => void checkOriginalCart()}>查看上次購物車變更結果</Button>}</Notice>)}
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
          ><UiText id="copy.51ff0f78c4fdd9e8f092" fallback={"在 YouTube 外部觀看商品影片"} /></a>
        )}
      </section>
      <section className={panelClass}>
        <h2 className="mb-3 text-lg font-semibold">指定倉庫</h2>
        <p>
          <WarehouseMark warehouse={product.warehouse} />（{product.warehouse.code}）
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {product.warehouse.postalCode} {warehouseAddressForMember(product.warehouse.address, !loading && !error && user?.id === scope.accountId && isCurrentWebSession(scope) ? user?.memberNo : null) || "會員編號待確認"}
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
            {feedback && <p role="status">{feedback}</p>}
            {(pendingCart || buyBarrier || recoveryError) && <Notice warning><UiText id="copy.cb252d95efc809c23e82" fallback={"原操作尚待核對，請勿重複加入。"} />{(pendingCart || buyBarrier) && <Button variant="outline" disabled={busy} onClick={() => void checkOriginalCart()}>查看上次購物車變更結果</Button>}</Notice>}
            <Button asChild variant="outline" className="h-12 w-full"><Link href="/mall/cart">查看購物車（不會重送）</Link></Button>
            {intent === "buy" && (
              <p className="text-xs text-muted-foreground"><UiText id="copy.4102c1966b8f4854283e" fallback={"本次僅結帳此規格；購物車已有同規格會合併數量，請在結帳頁核對。"} /></p>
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
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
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
        <Notice warning><UiText id="copy.d6a68eec10d1e3020f31" fallback={"找不到此商品，請返回商城重新選購。"} /></Notice>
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
        <ProductOptions key={`${product.data.id}:${scope.epoch}`} product={product.data} />
      ) : (
        <Notice>找不到此商品。</Notice>
      )}
    </MallShell>
  );
}
