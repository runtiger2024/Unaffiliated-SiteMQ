import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { useRef, useState, useSyncExternalStore } from "react";
import { getWebSession, subscribeWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { RecoverableSection } from "@/components/RecoverableSection";
import { ReadFreshness } from "@/components/OperationFeedback";
import { failureKind } from "@/lib/operationFeedback";
import { useCartChanges, expectedCartLine, useCartOperationGate } from "./useCartChanges";
import { CartChangeSummary, UnavailableItems } from "./WMFeatures";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { MallInputs } from "@shared/mall";
import {
  CartLine,
  Empty,
  ErrorState,
  FeeNotice,
  Loading,
  MallAccountGate,
  MallShell,
  Notice,
  ShopUnavailable,
  panelClass,
} from "./components";
import {
  cartGroups,
  chosenItems,
  deliveryLabel,
  money,
  saleText,
} from "./helpers";

export function CartContent() {
  const scope=useSyncExternalStore(subscribeWebSession,getWebSession,getWebSession);
  return <CartScopedContent key={`${scope.accountId}:${scope.epoch}`} />;
}
function CartScopedContent() {
  const gate = useCartOperationGate();
  const scope = gate.scope;
  const lock = useRef(false);
  const utils = trpc.useUtils();
  const config = trpc.mall.config.useQuery();
  const cart = trpc.mall.cart.useQuery(undefined, { refetchOnWindowFocus: true, staleTime: 0 });
  const changes = useCartChanges(JSON.stringify([scope.accountId,scope.epoch,"full-cart"]), cart.data);
  const [batchBusy, setBatchBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const update = trpc.mall.updateCart.useMutation();
  const remove = trpc.mall.removeCart.useMutation();
  const busy = gate.blocked || batchBusy || checking || update.isPending || remove.isPending;
  // A full original receipt is required before updating the latest-cart cache.
  const write = async (input: MallInputs["updateCart"] | {ids:number[]}) => {
    const kind = "ids" in input ? "mall_cart_remove" : "mall_cart_update";
    const identity = gate.prepare(kind, "ids" in input ? input.ids[0] : input.id);
    if (!identity || !isCurrentWebSession(scope)) return false;
    try {
      const data = "ids" in input
        ? await remove.mutateAsync({ids:input.ids,operationKey:identity.key})
        : await update.mutateAsync({...input,operationKey:identity.key});
      if(!isCurrentWebSession(scope))return false;
      if(!gate.complete(identity,data.operation))throw new Error("尚未確認原操作");
      utils.mall.cart.setData(undefined,data);
      return true;
    } catch(e) {
      gate.fail(identity,e);
      return false;
    }
  };
  const mutate = async (input: MallInputs["updateCart"]) => {
    if(lock.current || busy || !gate.canWrite())return;
    lock.current=true;setBatchBusy(true);
    try { await write(input); }
    finally {lock.current=false;if(isCurrentWebSession(scope))setBatchBusy(false);}
  };
  const deleteLines = async (ids:number[]) => {
    if(lock.current || busy || !gate.canWrite())return;
    lock.current=true;
    if(!window.confirm(ids.length>1?"要移除所有已勾選商品嗎？":"要移除此商品嗎？")){lock.current=false;return;}
    setBatchBusy(true);
    try {
      // Each line has its own original key and receipt; stop at the first unknown.
      for(const id of ids){if(!isCurrentWebSession(scope)||!await write({ids:[id]}))return;}
      if(isCurrentWebSession(scope))toast.success("已移除商品");
    }finally{lock.current=false;if(isCurrentWebSession(scope))setBatchBusy(false);}
  };
  const selectAll = async(selected:boolean) => {
    if(lock.current||busy||!gate.canWrite())return;
    lock.current=true;setBatchBusy(true);
    try {
      for(const item of cart.data?.items ?? []){
        if(!isCurrentWebSession(scope))return;
        if((item.available||!selected)&&item.selected!==selected)
          if(!await write({id:item.id,selected,expectedLine:expectedCartLine(item)}))return;
      }
    }finally{lock.current=false;if(isCurrentWebSession(scope))setBatchBusy(false);}
  };
  const checkOriginal = async() => {
    if(lock.current||checking||!isCurrentWebSession(scope))return;
    lock.current=true;setChecking(true);
    try{await gate.confirm(request=>{if(request.path!=="operationResults.get")throw new Error("Invalid cart reader");return utils.client.operationResults.get.query(request.input);});}
    finally{lock.current=false;if(isCurrentWebSession(scope))setChecking(false);}
  };
  const readAndReview = async() => {
    if(lock.current||checking||!isCurrentWebSession(scope))return;
    lock.current=true;setChecking(true);
    try{const fresh=await cart.refetch();if(!isCurrentWebSession(scope)||fresh.error||!fresh.data)return;if(window.confirm("已重新讀取。請核對最新品項；確認後才可繼續修改或結帳。"))gate.acknowledgeFreshRead();}
    finally{lock.current=false;if(isCurrentWebSession(scope))setChecking(false);}
  };
  const recovery = <Notice warning>
    {gate.message || "原購物車操作尚待核對；請勿修改或結帳。"}
    {gate.pending && <Button variant="outline" disabled={checking||batchBusy} onClick={()=>void checkOriginal()}>查看上次購物車變更結果</Button>}
    <Button variant="outline" disabled={checking||batchBusy} onClick={()=>void readAndReview()}>重新讀取並人工確認</Button>
    <Link href="/mall/orders">查看訂單紀錄</Link>
  </Notice>;
  if (cart.isLoading || config.isLoading) return <Loading />;
  if (cart.error && !cart.data) return <ErrorState retry={() => void cart.refetch()} />;
  if (config.error) return <ErrorState retry={() => void config.refetch()} />;
  const data = cart.data;
  if (!data?.items.length)
    return (
      <Empty title="購物車還沒有商品">
        {gate.blocked && recovery}
        <Button asChild className="min-h-12">
          <Link href="/mall">開始選購</Link>
        </Button>
      </Empty>
    );
  const chosen = chosenItems(data);
  const selectedIds = data.items.filter(i => i.selected).map(i => i.id);
  return (
    <div className="mall-with-bottom-bar space-y-5">
      {!config.data?.enabled && <ShopUnavailable />}
      <Notice><UiText id="copy.37e45c7b3b06a0c47edd" fallback={"購物車與您的會員帳號同步；登入網站或 App 都可接續選購。結帳時會再次確認價格與可售數量。"} /></Notice>
      <ReadFreshness showReadTime={false} lastFetchedAt={cart.dataUpdatedAt ? new Date(cart.dataUpdatedAt) : null} pending={cart.isFetching} failed={!!cart.error}/>
      {cart.error && <RecoverableSection phase="refresh" hasConfirmedData={!!cart.data} failureKind={failureKind(cart.error)} onRetryRead={()=>cart.refetch()}><span/></RecoverableSection>}
      {gate.blocked && recovery}
      <CartChangeSummary changes={changes.changes} onViewed={changes.acknowledgeViewed}/>
      <UnavailableItems items={data.items} disabled={true} onUpdated={()=>cart.refetch()}/>
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">共 {data.items.length} 個品項</p>
        <Link
          href="/mall"
          className="inline-flex min-h-11 items-center text-sm text-primary"
        >
          繼續選購 →
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => void selectAll(true)}
        >
          全選可售商品
        </Button>
        <Button
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => void selectAll(false)}
        >
          取消全選
        </Button>
        <Button
          variant="ghost"
          className="min-h-11 text-destructive"
          disabled={busy || selectedIds.length === 0}
          onClick={() => void deleteLines(selectedIds)}
        >
          移除勾選商品
        </Button>
        <Button
          variant="ghost"
          className="min-h-11"
          disabled={checking || batchBusy || cart.isFetching}
          onClick={() => void cart.refetch()}
        >
          更新購物車
        </Button>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          {data.items.map(item => (
            <CartLine
              key={item.id}
              item={item}
              disabled={busy}
              update={mutate}
              remove={id => void deleteLines([id])}
            />
          ))}
        </div>
        <aside className={`${panelClass} space-y-4 lg:sticky lg:top-28`}>
          <h2 className="text-lg font-semibold">已勾選商品</h2>
          <p>{chosen.length} 個可結帳品項</p>
          <p className="mall-price text-2xl font-bold">
            {money(data.subtotal)}
          </p>
          <p className="text-sm text-muted-foreground"><UiText id="copy.051d2a1dd362efe437bc" fallback={"送倉後續集運另計；直送另計費用待客服確認，不計入此次商品款。"} /></p>
          <div className="mall-cart-desktop-cta">
            {busy ||
            cart.isFetching ||
            chosen.length === 0 || data.items.some(i=>i.selected&&!i.available) ||
            !config.data?.enabled ? (
              <Button className="h-12 w-full" disabled>
                目前無法結帳
              </Button>
            ) : (
              <Button asChild className="h-12 w-full">
                <Link href="/mall/checkout">前往結帳</Link>
              </Button>
            )}
          </div>
        </aside>
      </div>
      <section className={`${panelClass} space-y-4`}>
        <h2 className="text-xl font-semibold">配送安排</h2>
        {cartGroups(chosen).map(group => {
          const first = group.items[0];
          return (
            <div key={group.key} className="border-t pt-3">
              <p className="font-medium">
                {deliveryLabel[first.deliveryMode]}・<WarehouseMark warehouse={first.warehouse} />
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {saleText(first.sku)}・{group.items.length} 個品項
              </p>
            </div>
          );
        })}
        {chosen.length === 0 && (
          <p className="text-muted-foreground">請勾選可結帳商品。</p>
        )}
      </section>
      <FeeNotice />
      <div
        className="mall-buy-bar mall-cart-mobile-summary"
        aria-label="購物車結帳操作"
      >
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">
            已選 {chosen.length} 個品項・商品款
          </p>
          <p className="mall-price mall-summary-price">
            {money(data.subtotal)}
          </p>
        </div>
        {busy ||
        cart.isFetching ||
        chosen.length === 0 || data.items.some(i=>i.selected&&!i.available) ||
        !config.data?.enabled ? (
          <Button className="h-12 px-5" disabled>
            無法結帳
          </Button>
        ) : (
          <Button asChild className="h-12 px-5">
            <Link href="/mall/checkout">結帳（{chosen.length}）</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
export default function Cart() {
  return (
    <MallShell title="購物車">
      <MallAccountGate>
        <CartContent />
      </MallAccountGate>
    </MallShell>
  );
}
