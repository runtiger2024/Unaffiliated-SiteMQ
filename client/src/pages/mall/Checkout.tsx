import { useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useSearch } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import type { MallInputs } from "@shared/mall";
import {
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
  cartReviewSignature,
  checkoutPayload,
  checkoutView,
  checkoutRetryKey,
  chosenItems,
  clearRetryKey,
  definitiveCheckoutFailure,
  deliveryLabel,
  errorMessage,
  money,
  saleText,
  skuText,
  type RetryStorage,
} from "./helpers";

type Attempt = { payload: MallInputs["checkout"]; storageKey: string };
function sessionStore(): RetryStorage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
function CheckoutContent() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const search = useSearch();
  const config = trpc.mall.config.useQuery();
  const cart = trpc.mall.cart.useQuery(undefined, {
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [invoiceType, setInvoiceType] = useState<"PERSONAL" | "COMPANY">(
    "PERSONAL"
  );
  const [taxId, setTaxId] = useState("");
  const [invoiceTitle, setInvoiceTitle] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [reviewedSignature, setReviewedSignature] = useState<string | null>(
    null
  );
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const checkout = trpc.mall.checkout.useMutation();
  const submit = async () => {
    if (lock.current || !user) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    let active = attempt;
    try {
      if (!active) {
        if (
          !cart.data ||
          !reviewedSignature ||
          reviewedSignature !==
            cartReviewSignature(checkoutView(cart.data, search))
        )
          throw new Error("請確認最新商品明細與費用說明。");
        const fresh = await cart.refetch();
        if (fresh.error || !fresh.data) {
          setMessage("無法確認最新購物車，請重新載入後再試。");
          return;
        }
        const freshView = checkoutView(fresh.data, search);
        if (cartReviewSignature(freshView) !== reviewedSignature) {
          setReviewedSignature(null);
          setMessage(
            "購物車的價格、數量或配送安排已更新，請重新查看明細並確認。"
          );
          return;
        }
        const selected = chosenItems(freshView);
        if (
          !selected.length ||
          freshView.items.some(i => i.selected && !i.available)
        ) {
          setReviewedSignature(null);
          setMessage("所選商品目前無法結帳，請返回購物車調整。");
          return;
        }
        const freshConfig = await config.refetch();
        if (freshConfig.error || !freshConfig.data?.enabled) {
          setMessage("商城目前暫無法建立新訂單，既有訂單仍可處理。");
          return;
        }
        const draft: Omit<MallInputs["checkout"], "idempotencyKey"> = {
          cartItemIds: selected.map(i => i.id),
          recipient: { name, phone, address },
          invoice: {
            taxId: invoiceType === "COMPANY" ? taxId : undefined,
            invoiceTitle: invoiceType === "COMPANY" ? invoiceTitle : undefined,
            email: email || undefined,
          },
          customerNote: note || undefined,
        };
        try {
          // Validate locally before making any checkout request; no amount is sent.
          checkoutPayload(draft, "validate_only");
        } catch {
          setMessage(
            "請填寫完整收件資料，企業發票須提供 8 碼統編與抬頭，Email 請使用有效格式。"
          );
          return;
        }
        const retry = await checkoutRetryKey(
          user.id,
          draft,
          sessionStore(),
          window.crypto
        );
        active = {
          payload: checkoutPayload(draft, retry.key),
          storageKey: retry.storageKey,
        };
        setAttempt(active);
      }
      const result = await checkout.mutateAsync(active.payload);
      clearRetryKey(sessionStore(), active.storageKey);
      await Promise.all([
        utils.mall.cart.invalidate(),
        utils.mall.orders.invalidate(),
      ]);
      toast.success(`訂單已成立，應付 ${money(result.amount)}`);
      navigate(`/mall/orders/${result.orderId}`);
    } catch (e) {
      if (active && !definitiveCheckoutFailure(e)) {
        setMessage(
          "尚未確認訂單結果，請按「重試同一筆訂單」查詢並完成此筆下單，勿另開頁面重複結帳。"
        );
        // Keep the exact payload and random key, even if the cart was cleared server-side.
      } else {
        setAttempt(null);
        setReviewedSignature(null);
        setMessage(
          errorMessage(e, "結帳未完成，請確認資料與最新購物車後再試。")
        );
        await cart.refetch();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (!attempt && (cart.isLoading || config.isLoading)) return <Loading />;
  if (!attempt && cart.error)
    return <ErrorState retry={() => void cart.refetch()} />;
  if (!attempt && config.error)
    return <ErrorState retry={() => void config.refetch()} />;
  if (!attempt && !config.data?.enabled) return <ShopUnavailable />;
  const data = cart.data ? checkoutView(cart.data, search) : undefined;
  const selected = data ? chosenItems(data) : [];
  if (!attempt && selected.length === 0)
    return (
      <Empty title="請先勾選可結帳商品">
        <Button asChild className="min-h-12">
          <Link href="/mall/cart">返回購物車</Link>
        </Button>
      </Empty>
    );
  const reviewed = data && reviewedSignature === cartReviewSignature(data);
  const frozen = busy || !!attempt;
  return (
    <>
      {new URLSearchParams(search).has("item") && (
        <Notice>
          立即購買：本次只結帳此規格，其他購物車商品保留；若已有相同規格，數量已合併，請核對明細。
        </Notice>
      )}
      <Notice>
        一次全額銀行轉帳，訂單成立後顯示付款帳戶。請先核對商品明細；我們會在成立訂單時再次確認售價與可售數量。
      </Notice>
      <FeeNotice />
      {message && (
        <div role="alert">
          <Notice warning>{message}</Notice>
        </div>
      )}
      <form
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
        className="grid items-start gap-6 lg:grid-cols-[1fr_340px]"
      >
        <div className="space-y-5">
          <fieldset disabled={frozen} className={`${panelClass} space-y-4`}>
            <legend className="sr-only">收件資料</legend>
            <h2 className="text-xl font-semibold">收件資料</h2>
            <div className="space-y-2">
              <Label htmlFor="recipient-name">收件人姓名</Label>
              <Input
                id="recipient-name"
                autoComplete="name"
                value={name}
                maxLength={128}
                required
                onChange={e => setName(e.target.value)}
                className="h-12 text-base"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recipient-phone">聯絡電話</Label>
              <Input
                id="recipient-phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                maxLength={32}
                required
                onChange={e => setPhone(e.target.value)}
                className="h-12 text-base"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recipient-address">完整台灣收件地址</Label>
              <Textarea
                id="recipient-address"
                autoComplete="street-address"
                value={address}
                maxLength={2000}
                required
                onChange={e => setAddress(e.target.value)}
                className="min-h-24 text-base"
              />
            </div>
            <p className="text-sm text-muted-foreground">
              送倉商品後續集運時另行安排收件與運費；本次填寫資料用於訂單聯繫與直送配送。
            </p>
          </fieldset>
          <fieldset disabled={frozen} className={`${panelClass} space-y-4`}>
            <legend className="sr-only">發票資料</legend>
            <h2 className="text-xl font-semibold">發票資料</h2>
            <div className="flex gap-5">
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="invoice-type"
                  checked={invoiceType === "PERSONAL"}
                  onChange={() => setInvoiceType("PERSONAL")}
                  className="h-4 w-4 accent-primary"
                />
                個人發票
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="invoice-type"
                  checked={invoiceType === "COMPANY"}
                  onChange={() => setInvoiceType("COMPANY")}
                  className="h-4 w-4 accent-primary"
                />
                企業發票
              </label>
            </div>
            {invoiceType === "COMPANY" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="tax-id">公司統一編號</Label>
                  <Input
                    id="tax-id"
                    inputMode="numeric"
                    pattern="[0-9]{8}"
                    maxLength={8}
                    required
                    value={taxId}
                    onChange={e => setTaxId(e.target.value)}
                    className="h-12 text-base"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="invoice-title">公司發票抬頭</Label>
                  <Input
                    id="invoice-title"
                    maxLength={128}
                    required
                    value={invoiceTitle}
                    onChange={e => setInvoiceTitle(e.target.value)}
                    className="h-12 text-base"
                  />
                </div>
              </>
            )}
            <div className="space-y-2">
              <Label htmlFor="invoice-email">發票 Email（選填）</Label>
              <Input
                id="invoice-email"
                type="email"
                autoComplete="email"
                maxLength={320}
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="h-12 text-base"
              />
            </div>
            <p className="text-sm text-muted-foreground">
              成立訂單後保留此次發票資料，開立進度可在訂單查看。
            </p>
          </fieldset>
          <div className={`${panelClass} space-y-2`}>
            <Label htmlFor="customer-note">訂單備註（選填）</Label>
            <Textarea
              id="customer-note"
              disabled={frozen}
              value={note}
              maxLength={2000}
              onChange={e => setNote(e.target.value)}
              className="min-h-24 text-base"
            />
          </div>
        </div>
        <aside className={`${panelClass} space-y-4 lg:sticky lg:top-28`}>
          <h2 className="text-xl font-semibold">商品與配送明細</h2>
          {cartGroups(selected).map(group => (
            <section key={group.key} className="space-y-3 border-b pb-3">
              <p className="text-sm font-semibold">
                {deliveryLabel[group.items[0].deliveryMode]}・
                {group.items[0].warehouse.name}
              </p>
              {group.items.map(item => (
                <div key={item.id} className="space-y-1 text-sm">
                  <p>{item.product.name}</p>
                  <p className="text-muted-foreground">
                    {skuText(item.sku)}・{saleText(item.sku)}
                  </p>
                  <p>
                    {item.quantity} 件 × {money(item.currentPrice)}
                  </p>
                  <p className="mall-price text-right font-medium">
                    {money(item.lineTotal)}
                  </p>
                </div>
              ))}
            </section>
          ))}
          {data && !attempt && (
            <div className="flex flex-wrap justify-between gap-2">
              <span>商品應付金額</span>
              <strong className="mall-price text-xl">
                {money(data.subtotal)}
              </strong>
            </div>
          )}
          {attempt && (
            <Notice warning>
              正在確認同一筆訂單結果，請勿重複建立其他訂單。
            </Notice>
          )}
          <p className="text-sm leading-relaxed text-muted-foreground">
            直送另計費用尚待客服確認，不視為零元；後續報價需您同意，非零費用須全額補款核准。
          </p>
          {!attempt && (
            <label className="flex items-start gap-3 text-sm leading-relaxed">
              <input
                type="checkbox"
                checked={!!reviewed}
                disabled={busy || cart.isFetching}
                onChange={e =>
                  setReviewedSignature(
                    e.target.checked && data ? cartReviewSignature(data) : null
                  )
                }
                className="mt-1 h-5 w-5 shrink-0 accent-primary"
              />
              <span>
                我已核對最新商品、規格、數量、配送方式與費用包含範圍，並確認收件及發票資料。
              </span>
            </label>
          )}
          <Button
            type="submit"
            className="h-12 w-full text-base"
            disabled={busy || (!attempt && (!reviewed || cart.isFetching))}
          >
            {busy
              ? "確認訂單中…"
              : attempt
                ? "重試同一筆訂單"
                : "確認訂單・銀行轉帳"}
          </Button>
        </aside>
      </form>
    </>
  );
}
export default function Checkout() {
  return (
    <MallShell title="確認訂單" back="/mall/cart">
      <MallAccountGate>
        <CheckoutContent />
      </MallAccountGate>
    </MallShell>
  );
}
