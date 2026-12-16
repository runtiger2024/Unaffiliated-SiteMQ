import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { useAutomaticReconciliation, readOriginalReceipt } from "@/hooks/useAutomaticReconciliation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getWebSession, subscribeWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { createOperationController, saveOperationIndex, loadOperationIndex, removeOperationIndex } from "@/lib/operationFeedback";
import { OperationFeedback } from "@/components/OperationFeedback";
import { CartChangeSummary, UnavailableItems } from "./WMFeatures";
import { useCartChanges, useCartOperationGate } from "./useCartChanges";
import { Link, useLocation, useSearch } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  recipientSchema,
  mallCampaignSelectionSchema,
  invoiceSchema,
  type MallInputs,
  type MallCartDTO,
} from "@shared/mall";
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
import { Price, skuPricing } from "./v397";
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
  priceChangeReason,
  priceConfirmationIsCurrent,
  routeId,
  saleText,
  skuText,
  type RetryStorage,
} from "./helpers";

type Attempt = { payload: MallInputs["checkout"]; storageKey: string };
type Review = {
  signature: string;
  token: string | null;
  expiresAt: string | null;
};
type Field =
  | "name"
  | "phone"
  | "address"
  | "taxId"
  | "invoiceTitle"
  | "buyerName"
  | "email";
function sessionStore(): RetryStorage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
function hasPromotions(cart: MallCartDTO) {
  return chosenItems(cart).some(
    i => i.sku.warehousePricing?.promotion || i.sku.directPricing?.promotion
  );
}
export function CheckoutContent() {
  const scope = useSyncExternalStore(subscribeWebSession,getWebSession,getWebSession);
  return <CheckoutDraftContent key={`${scope.accountId}:${scope.epoch}`} />;
}
function CheckoutDraftContent() {
  const cartGate = useCartOperationGate();
  const scope = cartGate.scope;
  const operation = useRef<ReturnType<typeof createOperationController> | null>(null);
  const [operationState,setOperationState] = useState<"not_sent"|"submitting"|"succeeded"|"rejected"|"unknown"|"checking">("not_sent");
  const { user } = useAuth();
  const [recovered] = useState(() => {const saved=scope.accountId ? loadOperationIndex(scope.accountId) : null; return saved?.kind === "mall_checkout" ? saved : null;});
  const [recoverMessage,setRecoverMessage] = useState("正在自動查核先前訂單；查無不代表未成立，請勿重複下單。");
  const confirmRecovered = async () => {if(lock.current || !recovered || !mounted.current || !isCurrentWebSession(scope))return;lock.current=true;setBusy(true);try{const result=await readOriginalReceipt(() => utils.client.operationResults.get.query(recovered));if(!mounted.current || !isCurrentWebSession(scope))return;if(result.state==="confirmed"&&result.resourceType==="mall_order"&&result.resourceIds?.length===1&&Number.isSafeInteger(result.resourceIds[0])&&result.resourceIds[0]>0){if(!removeOperationIndex(scope.accountId ?? 0,recovered)){setRecoverMessage("訂單已確認，請查看訂單紀錄，勿重複下單。");return;}navigate(`/mall/orders/${result.resourceIds[0]}`);}else setRecoverMessage("上次下單結果尚未確認，查不到紀錄也不代表訂單未成立。請查看訂單紀錄，勿重複下單。");}catch{if(mounted.current && isCurrentWebSession(scope))setRecoverMessage("確認暫時無法完成，請稍後只查詢原訂單結果。");}finally{lock.current=false;if(mounted.current && isCurrentWebSession(scope))setBusy(false);}};
  const [, navigate] = useLocation();
  const search = useSearch();
  const utils = trpc.useUtils();
  const config = trpc.mall.config.useQuery();
  const quoteScope = useMemo(() => {
    const values = new URLSearchParams(search).getAll("item");
    if (!values.length) return undefined;
    const id = values.length === 1 ? routeId(values[0]) : null;
    const p=new URLSearchParams(search);
    const selected=p.has("campaign")?mallCampaignSelectionSchema.safeParse({campaignId:p.get("campaign"),expectedRevision:Number(p.get("revision")),termsVersion:p.get("terms"),accepted:true}):null;
    if(selected&&!selected.success)return null;
    const credit=p.get("credit");const creditQty=credit?Number(credit):undefined;
    if(credit&&(!Number.isSafeInteger(creditQty)||creditQty!<1))return null;
    return id === null ? null : { cartItemIds: [id],...(selected?.success?{campaign:selected.data}:{}),...(creditQty?{shoppingCreditMoneyCents:creditQty}:{}) };
  }, [search]);
  const cart = trpc.mall.cart.useQuery(quoteScope ?? undefined, {
    enabled: quoteScope !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [invoiceType, setInvoiceType] = useState<"PERSONAL" | "COMPANY">(
    "PERSONAL"
  );
  const [taxId, setTaxId] = useState("");
  const [invoiceTitle, setInvoiceTitle] = useState("");
  const [email, setEmail] = useState("");
  const emailDirty = useRef(false);
  const emailDefaultApplied = useRef(false);
  const invoiceProfile = trpc.auth.invoiceEmailProfile.useQuery(undefined, {
    enabled: !!scope.accountId && user?.id === scope.accountId,
    staleTime: 0, refetchOnWindowFocus: true,
  });
  const [note, setNote] = useState("");
  const [creditDraft,setCreditDraft]=useState("");
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [review, setReview] = useState<Review | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const profile = invoiceProfile.data;
    // Missing projection is not a verified identity or permission to infer from login email.
    if (!profile || profile.id !== scope.accountId || user?.id !== scope.accountId ||
        !Object.hasOwn(profile,"invoiceEmail") || !isCurrentWebSession(scope) ||
        emailDirty.current || emailDefaultApplied.current || busy || attempt || recovered ||
        operationState !== "not_sent") return;
    const candidate = typeof profile.invoiceEmail === "string" && profile.invoiceEmail.trim()
      ? profile.invoiceEmail.trim()
      : profile.invoiceEmail === null && typeof profile.effectiveInvoiceEmail === "string"
        ? profile.effectiveInvoiceEmail.trim() : "";
    if (candidate && invoiceSchema.safeParse({email:candidate}).success) setEmail(candidate);
    emailDefaultApplied.current = true;
  }, [invoiceProfile.data,scope.accountId,scope.epoch,user?.id,busy,attempt,recovered,operationState]);
  const checkout = trpc.mall.checkout.useMutation();
  const data = useMemo(
    () => cart.data ? checkoutView(cart.data, search) : undefined,
    [cart.data, search]
  );
  const changes = useCartChanges(JSON.stringify([scope.accountId,scope.epoch,quoteScope]), data);
  const selected = data ? chosenItems(data) : [];
  const signature = data ? cartReviewSignature(data) : null;
  useEffect(() => {
    if (review && !attempt && review.signature !== signature) {
      setReview(null);
      setMessage("商品、價格或配送明細已變更，請重新核對並明確確認。");
    }
  }, [signature, review, attempt]);
  const needsRecipient = selected.some(i => i.deliveryMode === "DIRECT_TW");
  const memberName = user?.name?.trim() || "";
  const mark = (field: Field) => setTouched(t => ({ ...t, [field]: true }));
  const errors: Partial<Record<Field, string>> = {};
  if (needsRecipient) {
    if (!name.trim()) errors.name = "請填寫直送收件人姓名";
    if (!phone.trim()) errors.phone = "請填寫直送聯絡電話";
    if (!address.trim()) errors.address = "請填寫完整台灣收件地址";
  }
  if (invoiceType === "COMPANY") {
    if (!/^[0-9]{8}$/.test(taxId.trim())) errors.taxId = "統編須為 8 碼數字";
    if (!invoiceTitle.trim()) errors.invoiceTitle = "請填寫公司發票抬頭";
  } else if (!memberName && !buyerName.trim())
    errors.buyerName = "請填寫發票買方姓名";
  if (email.trim() && !invoiceSchema.safeParse({ email: email.trim() }).success)
    errors.email = "請填寫有效的發票 Email";
  const fieldError = (field: Field) =>
    touched[field] && errors[field] ? (
      <p id={`${field}-error`} role="alert" className="mall-critical">
        {errors[field]}
      </p>
    ) : null;
  const fieldProps = (field: Field) => ({
    "aria-invalid": !!(touched[field] && errors[field]),
    "aria-describedby":
      touched[field] && errors[field] ? `${field}-error` : undefined,
    onBlur: () => mark(field),
    className: `h-12 text-base ${touched[field] && errors[field] ? "mall-critical-input" : ""}`,
  });
  useEffect(() => {
    if (!review?.expiresAt || attempt) return;
    const expire = () => {
      setReview(null);
      setMessage("價格確認已到期，請重新載入明細後再次勾選確認。");
      void cart.refetch();
    };
    const timer = window.setTimeout(
      expire,
      Math.max(0, new Date(review.expiresAt).getTime() - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [review, attempt]);
  const reviewNow = (checked: boolean) => {
    if (!checked || !data) {
      setReview(null);
      return;
    }
    if (
      cart.data?.priceConfirmationToken &&
      chosenItems(cart.data).length !== selected.length
    ) {
      setMessage(
        "尚未確認本次商品價格，請重新整理明細後再確認。"
      );
      setReview(null);
      return;
    }
    if (
      (quoteScope || data.priceConfirmationToken || hasPromotions(data)) &&
      !priceConfirmationIsCurrent(data)
    ) {
      setMessage("價格確認已到期或尚未取得，請更新購物車後重新確認。");
      setReview(null);
      void cart.refetch();
      return;
    }
    const deadlines = [
      data.priceConfirmationExpiresAt,
      ...selected.flatMap(i => [
        i.sku.warehousePricing?.promotion?.endsAt,
        i.sku.directPricing?.promotion?.endsAt,
      ]),
    ]
      .filter((v): v is string => !!v)
      .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
    setReview({
      signature: cartReviewSignature(data),
      token: data.priceConfirmationToken ?? null,
      expiresAt: deadlines[0] ?? null,
    });
    setMessage("");
  };
  const confirmCurrent = async () => {
    const active = attempt; const own = operation.current;
    if (!active || !own || lock.current || !mounted.current || !isCurrentWebSession(scope)) return;
    lock.current = true; setBusy(true);
    try {
        setOperationState("checking");
        const result = await own.confirm(input=>utils.client.operationResults.get.query(input));
        if (!mounted.current || !isCurrentWebSession(scope)) return;
        setOperationState(own.state);
        if (own.state === "succeeded" && result?.state === "confirmed" && result.resourceType === "mall_order" && result.resourceIds?.length === 1) {
          clearRetryKey(sessionStore(), active.storageKey);
          if (!removeOperationIndex(scope.accountId ?? 0, {kind:"mall_checkout",key:active.payload.idempotencyKey})) { setMessage("訂單已確認，請查看訂單紀錄，勿重複下單。"); return; }
          navigate(`/mall/orders/${result.resourceIds[0]}`);
        } else { setMessage("尚未確認此筆訂單結果，請先查看紀錄，勿重複下單。查無不代表未成立。"); }
    } finally { lock.current = false; if (mounted.current && isCurrentWebSession(scope)) setBusy(false); }
  };

  useAutomaticReconciliation(!!recovered, recovered?.key, confirmRecovered, busy);
  const submit = async () => {
    if (lock.current || attempt || recovered || !mounted.current || !user || !cartGate.canWrite()) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    let active: Attempt | null = null;
    try {
      if (!isCurrentWebSession(scope)) return;
      if (active) return;
      if (!active) {
        setTouched({
          name: true,
          phone: true,
          address: true,
          taxId: true,
          invoiceTitle: true,
          buyerName: true,
          email: true,
        });
        if (Object.keys(errors).length) {
          setMessage("請修正標示的必要欄位後再送出。");
          return;
        }
        if (
          !data ||
          !review ||
          review.signature !== cartReviewSignature(data)
        ) {
          setMessage("請明確勾選確認最新商品明細、價格與費用說明。");
          return;
        }
        if (
          review.expiresAt &&
          Date.now() >= new Date(review.expiresAt).getTime()
        ) {
          setReview(null);
          setMessage("價格確認已到期，請重新確認最新價格。");
          await cart.refetch();
          return;
        }
        const fresh = await cart.refetch();
        if (!mounted.current || !isCurrentWebSession(scope)) return;
        if (fresh.error || !fresh.data) {
          setMessage("無法確認最新購物車，請重新載入後再試。");
          return;
        }
        const freshView = checkoutView(fresh.data, search);
        if (
          cartReviewSignature(freshView) !== review.signature ||
          (review.token &&
            chosenItems(fresh.data).length !== chosenItems(freshView).length)
        ) {
          setReview(null);
          setMessage(
            "購物車的價格、規格、可售數量或配送安排已更新，請重新查看明細並確認。"
          );
          return;
        }
        const lines = chosenItems(freshView);
        if (
          !lines.length ||
          freshView.items.some(i => i.selected && !i.available)
        ) {
          setReview(null);
          setMessage("所選商品目前無法結帳，請返回購物車調整。");
          return;
        }
        const freshConfig = await config.refetch();
        if (!mounted.current || !isCurrentWebSession(scope)) return;
        if (freshConfig.error || !freshConfig.data?.enabled) {
          setMessage("商城目前暫無法建立新訂單，既有訂單仍可處理。");
          return;
        }
        const recipient = lines.some(i => i.deliveryMode === "DIRECT_TW")
          ? recipientSchema.parse({ name, phone, address })
          : null;
        const draft: Omit<MallInputs["checkout"], "idempotencyKey"> = {
          cartItemIds: lines.map(i => i.id),
          ...(fresh.data.campaign?{campaign:fresh.data.campaign}:{}),
          ...(fresh.data.shoppingCreditMoneyCents?{shoppingCreditMoneyCents:fresh.data.shoppingCreditMoneyCents}:{}),
          recipient,
          invoice: {
            ...(invoiceType === "COMPANY"
              ? { taxId, invoiceTitle }
              : !memberName
                ? { buyerName: buyerName.trim() }
                : {}),
            ...(email.trim() ? { email: email.trim() } : {}),
          },
          ...(review.token
            ? { priceConfirmation: { token: review.token, confirmed: true } }
            : {}),
          ...(note.trim() ? { customerNote: note.trim() } : {}),
        };
        if (!cartGate.canWrite()) return;
        checkoutPayload(draft, "validate_only");
        const retry = await checkoutRetryKey(
          user.id,
          draft,
          sessionStore(),
          window.crypto
        );
        if (!mounted.current || !isCurrentWebSession(scope)) return;
        active = {
          payload: checkoutPayload(draft, retry.key),
          storageKey: retry.storageKey,
        };
        if (!cartGate.canWrite()) return;
        setAttempt(active);
        operation.current = createOperationController({kind:"mall_checkout",key:active.payload.idempotencyKey},scope);
        if(!saveOperationIndex(user.id,{kind:"mall_checkout",key:active.payload.idempotencyKey})) {
          operation.current.dispatch();operation.current.fail();setOperationState("unknown");
          setMessage("本次尚未送出，請保留本頁並查看訂單紀錄，勿另開頁面重複下單。");
          return;
        }
      }
      if (!operation.current?.dispatch()) return;
      setOperationState("submitting");
      const result = await checkout.mutateAsync(active.payload);
      if (!mounted.current || !isCurrentWebSession(scope)) return;
      if (!Number.isSafeInteger(result.orderId) || result.orderId < 1 || !result.orderNo) throw new Error("未確認訂單");
      operation.current?.success(true);
      setOperationState("succeeded");
      clearRetryKey(sessionStore(), active.storageKey);
      if (!removeOperationIndex(scope.accountId ?? 0, {kind:"mall_checkout",key:active.payload.idempotencyKey})) { setMessage("訂單已確認，請查看訂單紀錄，勿重複下單。"); return; }
      await Promise.allSettled([
        utils.mall.cart.invalidate(),
        utils.mall.orders.invalidate(),
      ]);
      if (!mounted.current || !isCurrentWebSession(scope)) return;
      toast.success(
        `訂單 ${result.orderNo} 已成立，應付 ${money(result.amount)}`
      );
      navigate(`/mall/orders/${result.orderId}`);
    } catch (error) {
      if (!mounted.current || !isCurrentWebSession(scope)) return;
      operation.current?.fail();
      setOperationState(operation.current?.state ?? "not_sent");
      if (active) {
        setMessage(
          "正在確認上次下單結果；結果尚待確認，請查看訂單紀錄，勿重複結帳。"
        );
      } else {
        setAttempt(null);
        setReview(null);
        setMessage(
          priceChangeReason(error)
            ? "活動或價格確認已變更／到期，本次未成立訂單。請核對重載後的價格並再次明確確認。"
            : errorMessage(error, "結帳未完成，請確認資料與最新購物車後再試。")
        );
        await cart.refetch();
      }
    } finally {
      lock.current = false;
      if (mounted.current && isCurrentWebSession(scope)) setBusy(false);
    }
  };
  if (recovered) return <section className={panelClass}><h2>確認先前訂單</h2><p role="status">{recoverMessage}</p><Button variant="outline" disabled={busy} onClick={() => window.location.reload()}>重新整理</Button><Button asChild variant="outline"><Link href="/mall/orders">查看訂單紀錄</Link></Button></section>;
  if (!attempt && cartGate.blocked) return <section className={panelClass}>
    <h2>上次購物車變更尚待確認</h2><p role="status">{cartGate.message || "請先確認上次購物車變更的結果；目前顯示的內容不代表上次未送出，暫時不能結帳。"}</p>
    <Button asChild variant="outline"><Link href="/mall/cart">回購物車查看</Link></Button>
    <Button asChild variant="outline"><Link href="/mall/orders">查看訂單紀錄</Link></Button>
  </section>;
  if (quoteScope === null) return <Empty title="立即購買項目無效，請返回購物車重新選取" />;
  if (!attempt && (cart.isLoading || config.isLoading)) return <Loading />;
  if (!attempt && cart.error)
    return <ErrorState retry={() => void cart.refetch()} />;
  if (!attempt && config.error)
    return <ErrorState retry={() => void config.refetch()} />;
  if (!attempt && !config.data?.enabled) return <ShopUnavailable />;
  if (!attempt && selected.length === 0 && !data?.items.some(i=>i.selected&&!i.available))
    return (
      <Empty title="請先勾選可結帳商品">
        <Button asChild className="min-h-12">
          <Link href="/mall/cart">返回購物車</Link>
        </Button>
      </Empty>
    );
  const reviewed = !!data && review?.signature === cartReviewSignature(data);
  const frozen = busy || !!attempt || cartGate.blocked;
  return (
    <>
      {new URLSearchParams(search).has("item") && (
        <Notice><UiText id="copy.9afde13eb07567ffd0cd" fallback={"立即購買：本次只結帳此規格，其他購物車商品保留；若已有相同規格，數量已合併，請核對明細。"} /></Notice>
      )}
      <Notice><UiText id="copy.e4838da2a42fa13a0af4" fallback={"一次全額銀行轉帳，訂單成立後顯示付款帳戶。成立時會再次確認售價與可售數量。"} /></Notice>
      {data?.campaign&&<Notice><UiText id="copy.e7000e0756fd9afdee99" fallback={"活動模式：本次分單一件，條款 "} />{data.campaign.termsVersion}<UiText id="copy.bffba4eb5de88583f8d4" fallback={"；只使用server簽名活動價格。一般商品價格不變。"} /></Notice>}
      {!!data?.shoppingCreditMoneyCents&&<Notice><UiText id="copy.883b5e5d4896441ba24b" fallback={"購物金折抵已列入本次簽名明細；只扣原來源購物金，不扣星星老闆帳本或舊wallet，剩餘BASE款須人工全額核款。"} /></Notice>}
      {selected.length===1&&selected[0].quantity===1&&<div><label><UiText id="copy.fdfc4c1b6d99151ce007" fallback={"購物金折抵（NT$，需重新讀取簽名明細）"} /><Input value={creditDraft} onChange={e=>setCreditDraft(e.target.value)} disabled={busy||!!attempt}/></label><Button type="button" variant="outline" disabled={busy||!!attempt} onClick={()=>{const p=new URLSearchParams(search);if(!/^\d+(\.\d{1,2})?$/.test(creditDraft))return;const [whole,fraction=""]=creditDraft.split(".");const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));if(!Number.isSafeInteger(cents)||cents<1)return;p.set("item",String(selected[0].id));p.set("credit",String(cents));setReview(null);navigate(`/mall/checkout?${p}`);}}>重新取得折抵簽名價格</Button></div>}
      <FeeNotice />
      <CartChangeSummary changes={changes.changes} onViewed={changes.acknowledgeViewed}/>
      <UnavailableItems items={data?.items ?? []} disabled={true} onUpdated={async()=>{setReview(null);return cart.refetch();}}/>
      {attempt && <OperationFeedback operationIdentity={operation.current} state={operationState} pending={busy} onConfirmResult={confirmCurrent} onViewRecord={()=>navigate("/mall/orders")}/>}
      {message && (
        <p role="alert" className="mall-critical">
          {message}
        </p>
      )}
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
        className="grid items-start gap-6 lg:grid-cols-[1fr_340px]"
      >
        <div className="space-y-5">
          <section className={`${panelClass} space-y-2`}>
            <h2 className="text-xl font-semibold">會員與指定倉</h2>
            <p>
              會員：{memberName || "姓名待確認"} ·{" "}
              {user?.memberNo || "會員 RP 號待確認"}
            </p>
            <p className="text-sm text-muted-foreground"><UiText id="copy.0cc4a2c9ca8207d6665c" fallback={"商品送達指定倉庫後，將依您的會員編號辦理入庫。"} /></p>
            {cartGroups(selected)
              .filter(g => g.items[0].deliveryMode === "WAREHOUSE")
              .map(g => (
                <p key={g.key}>
                  送倉：<WarehouseMark warehouse={g.items[0].warehouse} />（{g.items[0].warehouse.code}
                  ）
                </p>
              ))}
          </section>
          {needsRecipient ? (
            <fieldset disabled={frozen} className={`${panelClass} space-y-4`}>
              <legend className="sr-only">直送收件資料</legend>
              <h2 className="text-xl font-semibold">直送收件資料</h2>
              <div className="space-y-2">
                <Label htmlFor="recipient-name">收件人姓名</Label>
                <Input
                  id="recipient-name"
                  autoComplete="name"
                  value={name}
                  maxLength={128}
                  required
                  onChange={e => setName(e.target.value)}
                  {...fieldProps("name")}
                />
                {fieldError("name")}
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
                  {...fieldProps("phone")}
                />
                {fieldError("phone")}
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
                  {...fieldProps("address")}
                />
                {fieldError("address")}
              </div>
              <p className="text-sm text-muted-foreground"><UiText id="copy.b6ceac1d839ca5db8836" fallback={"同一份台灣收件資料僅供本次直送商品；送倉群組不保存，後續集運另行安排。"} /></p>
            </fieldset>
          ) : (
            <Notice><UiText id="copy.0ee8923d25fabe2e5795" fallback={"送倉配送，無台灣收件資料。商品送至各指定倉庫，後續集運另行安排收件及運費。"} /></Notice>
          )}
          <fieldset disabled={frozen} className={`${panelClass} space-y-4`}>
            <legend className="sr-only">發票資料</legend>
            <h2 className="text-xl font-semibold">發票資料</h2>
            <div className="flex gap-5">
              {(["PERSONAL", "COMPANY"] as const).map(type => (
                <label key={type} className="customer-choice flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name="invoice-type"
                    checked={invoiceType === type}
                    onChange={() => setInvoiceType(type)}
                    className="h-4 w-4 accent-primary"
                  />
                  {type === "PERSONAL" ? "個人發票" : "企業發票"}
                </label>
              ))}
            </div>
            {invoiceType === "COMPANY" ? (
              <>
                <p className="mall-critical"><UiText id="copy.5cdc7ff01b4fd83b5732" fallback={"企業發票必填：8 碼統編＋公司抬頭"} /></p>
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
                    {...fieldProps("taxId")}
                  />
                  {fieldError("taxId")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="invoice-title">公司發票抬頭</Label>
                  <Input
                    id="invoice-title"
                    maxLength={128}
                    required
                    value={invoiceTitle}
                    onChange={e => setInvoiceTitle(e.target.value)}
                    {...fieldProps("invoiceTitle")}
                  />
                  {fieldError("invoiceTitle")}
                </div>
              </>
            ) : memberName ? (
              <p>個人發票買方姓名：{memberName}</p>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="invoice-buyer-name">發票買方姓名</Label>
                <Input
                  id="invoice-buyer-name"
                  maxLength={128}
                  required
                  value={buyerName}
                  onChange={e => setBuyerName(e.target.value)}
                  {...fieldProps("buyerName")}
                />
                {fieldError("buyerName")}
                <p className="text-sm text-muted-foreground"><UiText id="copy.bd315ab455893a2be9b6" fallback={"僅供個人發票，不是配送地址。"} /></p>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="invoice-email">發票 Email（選填）</Label>
              <Input
                id="invoice-email"
                type="email"
                autoComplete="email"
                maxLength={320}
                value={email}
                onChange={e => {emailDirty.current=true;setEmail(e.target.value);}}
                {...fieldProps("email")}
              />
              {fieldError("email")}
              {(invoiceProfile.error || (invoiceProfile.data && !Object.hasOwn(invoiceProfile.data,"invoiceEmail"))) && <p role="status" className="text-sm text-muted-foreground"><UiText id="copy.27bfcad1cb898e3cbd6d" fallback={"發票寄送預設暫未取得，可手動填寫；這不代表登入 Email 已驗證。"} /></p>}
            </div>
            <p className="text-sm text-muted-foreground"><UiText id="copy.d917c9aaadd8380cfc16" fallback={"成立訂單後保留此次發票資料，核款及費用確認後的開立進度可在訂單查看。"} /></p>
          </fieldset>
          <div className={`${panelClass} mall-customer-note space-y-2`}>
            <Label htmlFor="customer-note">訂單備註（選填）</Label>
            <Textarea
              id="customer-note"
              disabled={frozen}
              value={note}
              maxLength={2000}
              onChange={e => setNote(e.target.value)}
              className="min-h-24 text-base"
            />
            <p className="text-sm text-muted-foreground"><UiText id="copy.47980e59c719755dd2ca" fallback={"最多 2000 字，成立後不可編輯；客服可查看此備註。"} /></p>
          </div>
        </div>
        <aside className={`${panelClass} space-y-4 lg:sticky lg:top-28`}>
          <h2 className="text-xl font-semibold">商品與配送明細</h2>
          {cartGroups(selected).map(group => (
            <section key={group.key} className="space-y-3 border-b pb-3">
              <p className="text-sm font-semibold">
                {deliveryLabel[group.items[0].deliveryMode]}・
                <WarehouseMark warehouse={group.items[0].warehouse} />
              </p>
              {group.items.map(item => (
                <div key={item.id} className="space-y-1 text-sm">
                  <p>{item.product.name}</p>
                  <p className="text-muted-foreground">
                    {skuText(item.sku)}・{saleText(item.sku)}
                  </p>
                  <p>
                    {item.quantity} 件 ×{" "}
                    <Price
                      amount={item.currentPrice}
                      pricing={skuPricing(item.sku, item.deliveryMode)}
                    />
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
            <Notice warning><UiText id="copy.f8ffda338fb2ad6f8a1c" fallback={"正在確認同一筆訂單結果，請勿重複建立其他訂單。"} /></Notice>
          )}
          <p className="text-sm text-muted-foreground"><UiText id="copy.f775008a4c266ea39946" fallback={"直送另計費用尚待客服確認，不視為零元；後續報價需您同意，非零費用須全額補款核准。"} /></p>
          {!attempt && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={busy || cart.isFetching}
                onClick={() => {
                  setReview(null);
                  void cart.refetch();
                }}
              >
                重新載入最新明細
              </Button>
              <label className="customer-choice flex items-start gap-3 text-sm leading-relaxed">
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={busy || cart.isFetching}
                  onChange={e => reviewNow(e.target.checked)}
                  className="mt-1 h-5 w-5 shrink-0 accent-primary"
                />
                <span><UiText id="copy.501a619d9f28614c918b" fallback={"我已核對最新商品、規格、數量、配送方式、原價／活動有效價與費用包含範圍，並確認收件及發票資料。"} /></span>
              </label>
            </>
          )}
          {!attempt && <Button
            type="submit"
            className="h-12 w-full text-base"
            disabled={cartGate.blocked || busy || !!attempt || (!reviewed || cart.isFetching) || !!data?.items.some(i=>i.selected&&!i.available)}
          >
            {busy
              ? "確認訂單中…"
              : attempt
                ? "結果待確認"
                : "確認訂單・銀行轉帳"}
          </Button>}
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
