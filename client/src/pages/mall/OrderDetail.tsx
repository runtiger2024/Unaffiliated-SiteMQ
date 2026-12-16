import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { useAutomaticReconciliation } from "@/hooks/useAutomaticReconciliation";
import { useEffect, useRef, useState } from "react";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { PaymentProofHistory, createProofAttempt, recoverProofAttempt, proofConditions } from "./WMProof";
import { RecoverableSection } from "@/components/RecoverableSection";
import { failureKind } from "@/lib/operationFeedback";
import { Link, useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { ImageUpload } from "@/components/ImageUpload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import {
  mallInputs,
  type BankInfoDTO,
  type MallFulfillmentGroupDTO,
  type MallOrderDTO,
  type MallPaymentDTO,
} from "@shared/mall";
import {
  ErrorState,
  FeeNotice,
  Loading,
  MallAccountGate,
  MallShell,
  Notice,
  Photo,
  panelClass,
} from "./components";
import { ItemProgress, Price } from "./v397";
import {
  currentQuote,
  dateText,
  deliveryLabel,
  directCancel,
  errorMessage,
  extraLabel,
  fulfillmentLabel,
  imageUrl,
  invoiceLabel,
  money,
  orderLabel,
  paymentLabel,
  proofAllowed,
  routeId,
  saleText,
  skuText,
} from "./helpers";

function BankDetails({ bank }: { bank: BankInfoDTO }) {
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("已複製至剪貼簿");
    } catch {
      toast.error("無法複製，請手動選取帳號文字。");
    }
  };
  const fields = [
    ["銀行", bank.bankName],
    ["分行", bank.branchName],
    ...(bank.bankCode ? [["銀行代碼", bank.bankCode]] : []),
    ["帳號", bank.accountNumber],
    ["戶名", bank.accountName],
  ];
  return (
    <section className={`${panelClass} space-y-4`}>
      <h2 className="text-xl font-semibold">銀行轉帳資訊</h2>
      <dl className="space-y-3">
        {fields.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span className="break-all font-medium select-text">
                {value || "請洽客服確認"}
              </span>
              {value && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-11 w-11 shrink-0"
                  aria-label={`複製${label}`}
                  onClick={() => void copy(value)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm leading-relaxed text-muted-foreground"><UiText id="copy.f0da7bc8ab02196294b2" fallback={"請依本頁款項金額全額轉帳，並將憑證提供於對應款項。上傳不代表已核款，核款結果以訂單狀態為準。"} /></p>
    </section>
  );
}
export function PaymentProof({
  order,
  payment,
  refresh,
}: {
  order: MallOrderDTO;
  payment: MallPaymentDTO;
  refresh: () => Promise<void>;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  const [lastFive, setLastFive] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const scope = getWebSession();
  const [recovered] = useState(()=>recoverProofAttempt(payment,"mall_proof",scope));
  const attempt = useRef<ReturnType<typeof createProofAttempt> | null>(recovered.attempt);
  const [unknown,setUnknown] = useState(!!recovered.attempt || recovered.blocked);
  const [succeeded,setSucceeded] = useState(false);
  useEffect(()=>()=>attempt.current?.invalidate(),[]);
  const lock = useRef(false);
  const client = trpc.useUtils().client;
  const submit = trpc.mall.submitPaymentProof.useMutation();
  const [checking,setChecking] = useState(false);
 const originalSubject = useRef(payment.id); const alive = useRef(true); const subject = useRef(payment.id); subject.current = payment.id;
 useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
 const currentProof = () => alive.current && originalSubject.current === payment.id && subject.current === payment.id && isCurrentWebSession(scope);
  const confirmOriginal = async () => {if(lock.current||!attempt.current||!currentProof())return;lock.current=true;setChecking(true);try{const own = attempt.current; await own.confirm(input=>client.mall.proofReceipt.query(input));if(!currentProof() || attempt.current !== own)return;if(own.state==="succeeded"){setUnknown(false);setSucceeded(true);setUrls([]);setLastFive("");setNote("");setMessage("原憑證收件已確認，不代表已核款。");try{await refresh();}catch{setMessage("原憑證收件已確認；付款資料暫時無法更新，請只重讀。");}}else setMessage("尚未確認原憑證結果，查無不代表未送出；勿重複提交。");}finally{lock.current=false;if(currentProof())setChecking(false);}};
 useAutomaticReconciliation(unknown, attempt.current, confirmOriginal, checking);
  let conditionsReady = false;
  try { proofConditions(payment); conditionsReady=true; } catch {}
  const permitted = proofAllowed(order, payment) && conditionsReady && (payment.proofReview?.canSubmitProof ?? false);
  const handleSubmit = async () => {
    if (lock.current || !permitted || unknown || succeeded || !isCurrentWebSession(scope)) return;
    const parsed = mallInputs.submitPaymentProof.safeParse({
      orderId: order.id,
      paymentId: payment.id,
      proofUrl: urls[0],
      bankLastFive: lastFive || undefined,
      note: note || undefined,
      ...proofConditions(payment),
    });
    if (!parsed.success) {
      setMessage("請先上傳有效憑證，轉出帳號末五碼須為五位數字。");
      return;
    }
    lock.current = true;
    setMessage("");
    try {
      attempt.current = createProofAttempt(payment,scope);
      const result=await attempt.current.dispatch((submissionKey,expected)=>submit.mutateAsync({...parsed.data,...expected,submissionKey}));
      if(!isCurrentWebSession(scope)) return;
      if(!result){setUnknown(true);setMessage("尚未確認憑證送出結果，請查看原付款紀錄，勿重複上傳或轉帳。");return;}
      setSucceeded(true);
      setUrls([]);
      setLastFive("");
      setNote("");
      toast.success("憑證已送出，請等待人工核款");
      try { await refresh(); } catch { setMessage("憑證已收件；付款資料暫時無法更新，核款結果仍待確認。"); }
    } catch (e) {
      if(!isCurrentWebSession(scope)) return;
      setUnknown(true);
      setMessage(
        errorMessage(e, "尚未確認憑證送出結果，請更新訂單狀態後再試。")
      );
      try{await refresh();}catch{}
    } finally {
      lock.current = false;
    }
  };
  return (
    <section className={`${panelClass} space-y-4`}>
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold">
          {payment.purpose === "BASE" ? "商品全額轉帳" : "客服另計費用補款"}
        </h3>
        <Badge
          variant={payment.status === "APPROVED" ? "secondary" : "outline"}
        >
          {paymentLabel[payment.status]}
        </Badge>
      </div>
      <p className="mall-price text-2xl font-bold">{money(payment.amount)}</p>
      {payment.purpose === "EXTRA" && (
        <p className="text-sm text-muted-foreground">
          配送組 {payment.groupId}<UiText id="copy.674be689f2145f83f16e" fallback={"・請全額補款，不分訂金／尾款。 補款不適用商品款付款期限，請依此筆款項狀態提供憑證。"} /></p>
      )}
      <PaymentProofHistory payment={payment}/>
      {!conditionsReady && <Notice warning><UiText id="copy.b50002cffbc8ce2353d3" fallback={"請重新取得付款資料後再提交憑證。"} /></Notice>}
      {succeeded && <p role="status"><UiText id="copy.5f89105942180119e1fe" fallback={"憑證已收件，不代表已核款。"} /></p>}
      {recovered.blocked && <Notice warning>暫時無法確認憑證結果，請查看原付款紀錄，勿重複送出。</Notice>}
      {unknown && <p role="status" aria-busy={checking}>{checking ? "正在自動查核原憑證。" : "原憑證結果仍待確認；請查看原付款紀錄，勿重複送出。"}</p>}
      <Button variant="outline" onClick={()=>{if(isCurrentWebSession(scope))void refresh().catch(()=>{if(isCurrentWebSession(scope))setMessage("付款紀錄暫時無法更新，請稍後只重新讀取。");});}}>查看原付款紀錄</Button>
      {message && <p role="status">{message}</p>}
      {payment.proofUrl && imageUrl(payment.proofUrl) && (
        <a
          href={imageUrl(payment.proofUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
        >
          查看已提交憑證
        </a>
      )}
      {payment.status === "REVIEWING" && (
        <Notice><UiText id="copy.ca054784b330d6d6672a" fallback={"付款憑證已送出，目前等待客服核對款項，請勿重複上傳或重複轉帳。"} /></Notice>
      )}
      {payment.status === "APPROVED" && (
        <p className="text-sm text-muted-foreground">
          核款時間：{dateText(payment.reviewedAt)}
        </p>
      )}
      {permitted && (
        <form
          onSubmit={e => {
            e.preventDefault();
            void handleSubmit();
          }}
          className="space-y-4"
        >
          <fieldset disabled={submit.isPending || unknown || succeeded} className="space-y-4">
            <ImageUpload
              value={urls}
              onChange={setUrls}
              maxFiles={1}
              label="轉帳憑證"
            />
            <div className="space-y-2">
              <Label htmlFor={`last-five-${payment.id}`}>
                轉出帳號末五碼（選填）
              </Label>
              <Input
                id={`last-five-${payment.id}`}
                inputMode="numeric"
                maxLength={5}
                pattern="[0-9]{5}"
                value={lastFive}
                onChange={e => setLastFive(e.target.value)}
                className="h-12 text-base"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`proof-note-${payment.id}`}>
                轉帳說明（選填）
              </Label>
              <Textarea
                id={`proof-note-${payment.id}`}
                maxLength={2000}
                value={note}
                onChange={e => setNote(e.target.value)}
                className="text-base"
              />
            </div>
          </fieldset>
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <Button
            type="submit"
            className="min-h-12 w-full"
            disabled={submit.isPending || unknown || succeeded || !urls.length}
          >
            {submit.isPending ? "送出中…" : "送出憑證・等待核款"}
          </Button>
        </form>
      )}
      {!permitted && ["PENDING", "REJECTED"].includes(payment.status) && (
        <Notice warning><UiText id="copy.9d3547f129816f713b2c" fallback={"此訂單目前無法提交付款憑證，如需協助請聯絡客服。"} /></Notice>
      )}
    </section>
  );
}
export function FulfillmentGroup({
  group,
  orderOpen,
  refresh,
}: {
  group: MallFulfillmentGroupDTO;
  orderOpen: boolean;
  refresh: () => Promise<void>;
}) {
  const quote = currentQuote(group);
  const [confirm, setConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [message, setMessage] = useState("");
  const scope=getWebSession();const quoteLock=useRef(false);const [quoteUnknown,setQuoteUnknown]=useState(false);
  const accept = trpc.mall.acceptExtraCharge.useMutation();
  const acceptQuote = async () => {
    if (!quote || !agreed || accept.isPending || quoteLock.current || quoteUnknown || !isCurrentWebSession(scope)) return;
    quoteLock.current=true;
    try {
      const result=await accept.mutateAsync({
        groupId: group.id,
        quoteRevision: quote.revision,
      });
      if(result.id!==group.id||result.quoteRevision!==quote.revision||!result.quotes.some(q=>q.id===quote.id&&q.status==="ACCEPTED"&&!!q.acceptedAt))throw new Error("報價結果未確認");
      if(!isCurrentWebSession(scope))return;
      setConfirm(false);setAgreed(false);
      toast.success("已確認客服報價");
      try{await refresh();}catch{if(isCurrentWebSession(scope))setMessage("報價確認已記錄；訂單資料暫時無法更新，請只重讀。");}
    } catch (e) {
      if(!isCurrentWebSession(scope))return;setQuoteUnknown(true);
      setMessage("尚未確認報價同意結果，請只重新讀取原訂單，勿重複送出。");
    } finally {quoteLock.current=false;
    }
  };
  return (
    <section className={`${panelClass} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          配送組 {group.id}・{deliveryLabel[group.deliveryMode]}
        </h3>
        <Badge variant="outline">{fulfillmentLabel[group.status]}</Badge>
      </div>
      {group.progress === "MIXED" && (
        <Notice><UiText id="copy.3679a66a59aae5c0a5ab" fallback={"各品項進度不同，請以下方逐品項貨態為準。"} /></Notice>
      )}
      <p className="text-sm">
        指定倉庫：<WarehouseMark warehouse={group.warehouseSnapshot} />（{group.warehouseSnapshot.code}
        ）
      </p>
      <p className="text-sm text-muted-foreground">
        {saleText({
          saleMode: group.saleMode,
          leadTimeDays: group.items[0]?.leadTimeDays ?? null,
        })}
      </p>
      {group.trackingNumber && (
        <div className="rounded-xl bg-primary/5 p-4">
          <p className="font-medium">{group.carrier || "配送物流"}</p>
          <p className="mt-1 break-all select-text">
            物流單號：{group.trackingNumber}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            出貨時間：{dateText(group.fulfilledAt)}
          </p>
        </div>
      )}
      <div className="space-y-4">
        {group.items.map(item => (
          <div key={item.id} className="flex items-start gap-3 border-t pt-4">
            <div className="w-20 shrink-0">
              <Photo
                url={item.snapshot.imageUrl}
                alt={item.snapshot.productName}
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium">{item.snapshot.productName}</p>
              <p className="text-sm text-muted-foreground">
                {skuText(item.snapshot)}
              </p>
              <p className="text-sm">
                {item.quantity} 件 ×{" "}
                <Price
                  amount={item.unitPrice}
                  pricing={item.snapshot.pricing}
                />
              </p>
              <p className="mall-price font-medium">{money(item.lineTotal)}</p>
              <ItemProgress item={item} />
              <p className="break-words text-sm">
                物流商：{item.carrier || "未提供"}
              </p>
              <p className="break-all text-sm select-text">
                物流單號：{item.trackingNumber || "未提供"}
              </p>
              {item.deliveryMode === "WAREHOUSE" && item.packageId && (
                <Link
                  href="/dashboard/packages"
                  className="inline-flex min-h-11 items-center text-sm text-primary underline"
                >
                  查看會員包裹（預報 {item.packageId}）
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>
      {group.deliveryMode === "WAREHOUSE" ? (
        <Notice><UiText id="copy.73dfa7c9123c413a42d3" fallback={"商品送至指定倉庫後，仍需另行安排台灣集運，運費另計。"} /></Notice>
      ) : (
        <>
          {group.recipientSnapshot ? (
            <div className="text-sm">
              <p>直送收件人：{group.recipientSnapshot.name}</p>
              <p>{group.recipientSnapshot.phone}</p>
              <p>{group.recipientSnapshot.address}</p>
            </div>
          ) : (
            <Notice warning><UiText id="copy.1fc7f6e7a569279ab7f7" fallback={"直送收件資料未提供，請聯絡客服確認。"} /></Notice>
          )}
          <Notice warning>{extraLabel[group.extraChargeStatus]}</Notice>
          {quote ? (
            <div className="space-y-3 rounded-xl border p-4">
              <p className="font-semibold">
                客服另計費用報價：{money(quote.amount)}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                {quote.description}
              </p>
              <p className="text-sm text-muted-foreground">
                報價時間：{dateText(quote.createdAt)}
                {quote.acceptedAt
                  ? `・同意時間：${dateText(quote.acceptedAt)}`
                  : ""}
              </p>
              {quote.status === "QUOTED" && orderOpen && (
                <Button
                  className="min-h-12"
                  disabled={accept.isPending}
                  onClick={() => {
                    setConfirm(true);
                    setMessage("");
                  }}
                >
                  查看並同意報價
                </Button>
              )}
              {quote.status === "ACCEPTED" &&
                quote.amount !== "0.00" &&
                quote.amount !== "0" && (
                  <p className="text-sm text-muted-foreground"><UiText id="copy.57121a6afabc3888fd0d" fallback={"請於付款區查看此配送組的補款金額並上傳全額轉帳憑證。"} /></p>
                )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground"><UiText id="copy.a7f8659a2d7e12e2f6d5" fallback={"偏遠、上樓、組裝需求由客服確認，目前未確認的費用不視為零元。"} /></p>
          )}
          <Notice><UiText id="copy.b2ec613f4f9620b6bc6c" fallback={"直送台灣物流已包含於商品直送價，不需另建集運單支付相同運費。"} /></Notice>
        </>
      )}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Dialog
        open={confirm}
        onOpenChange={open => {
          if (!accept.isPending) {
            setConfirm(open);
            if (!open) setAgreed(false);
          }
        }}
      >
        <DialogContent className="mall-theme max-h-[88dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>確認另計費用報價</DialogTitle>
            <DialogDescription><UiText id="copy.e5ba58762529118092e8" fallback={"請完整查看客服說明。若報價需另付費用，同意後仍須全額補款，並經核款通過後才會安排配送。"} /></DialogDescription>
          </DialogHeader>
          {quote && (
            <>
              <p className="mall-price text-2xl font-bold">
                {money(quote.amount)}
              </p>
              <p className="whitespace-pre-wrap break-words leading-relaxed">
                {quote.description}
              </p>
            </>
          )}
          <label className="customer-choice flex items-start gap-3 text-sm leading-relaxed">
            <input
              type="checkbox"
              checked={agreed}
              onChange={e => setAgreed(e.target.checked)}
              disabled={accept.isPending}
              className="mt-1 h-5 w-5 shrink-0 accent-primary"
            /><UiText id="copy.b5e091fde9ee49744e1d" fallback={"我已閱讀並同意這份客服報價與另計服務內容。"} /></label>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={accept.isPending}
              onClick={() => {
                setConfirm(false);
                setAgreed(false);
              }}
            >
              再考慮
            </Button>
            <Button
              disabled={!agreed || accept.isPending || quoteUnknown}
              onClick={() => void acceptQuote()}
            >
              {accept.isPending ? "確認中…" : "同意這份報價"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
export function assertCanCancelDirectly(order: MallOrderDTO): void {
  if (!directCancel(order)) {
    throw new Error("此訂單僅能在未付款且未提交憑證時取消");
  }
}

export function OrderActions({
  order,
  refresh,
}: {
  order: MallOrderDTO;
  refresh: () => Promise<void>;
}) {
  const [action, setAction] = useState<"cancel" | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const scope=getWebSession();const [unknown,setUnknown]=useState(false);const [complete,setComplete]=useState(false);
  const cancel = trpc.mall.cancel.useMutation();
  const busy = cancel.isPending || unknown || complete;
  const automatic = directCancel(order);
  const submit = async () => {
    if (!reason.trim() || lock.current || busy || action !== "cancel" || !isCurrentWebSession(scope)) return;
    lock.current = true;
    try {
      assertCanCancelDirectly(order);
      const result=await cancel.mutateAsync({ orderId: order.id, reason: reason.trim() });
      if(!result.success||result.orderId!==order.id||result.outcome!=="CANCELLED")throw new Error("取消結果未確認");
      if(!isCurrentWebSession(scope))return;setComplete(true);
      toast.success("未付款訂單已取消");
      setAction(null);
      setReason("");
      try{await refresh();}catch{if(isCurrentWebSession(scope))setMessage("取消已確認；訂單資料暫時無法更新，請只重讀。");}
    } catch (e) {
      if(isCurrentWebSession(scope)){setUnknown(true);setMessage("尚未確認取消結果，請只重讀原訂單，勿重複取消。");}
    } finally {
      lock.current = false;
    }
  };
  return (
    <>
      <section className={`${panelClass} space-y-4`}>
        <h2 className="text-xl font-semibold">
          {automatic ? "取消未付款訂單" : "採購說明"}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground"><UiText id="copy.8ca94eed9deccccf298e" fallback={"完成核款後安排採購，請付款前確認規格及配送方式；供貨或訂單問題請聯絡客服。"} /></p>
        {message&&<p role="status">{message}</p>}
        {(unknown||complete)&&<Button variant="outline" onClick={()=>{if(isCurrentWebSession(scope))void refresh().catch(()=>{});}}>查看原訂單</Button>}
        {automatic && !unknown && !complete && (
          <Button
            variant="outline"
            className="min-h-12"
            onClick={() => {
              setAction("cancel");
              setMessage("");
            }}
          >
            取消未付款訂單
          </Button>
        )}
      </section>
      <Dialog
        open={!!action}
        onOpenChange={open => {
          if (!open && !busy) {
            setAction(null);
            setMessage("");
          }
        }}
      >
        <DialogContent className="mall-theme max-h-[88dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>確認取消未付款訂單</DialogTitle>
            <DialogDescription><UiText id="copy.8978caf5ebb6413e953a" fallback={"取消後不再保留商品數量，若要購買請重新下單。"} /></DialogDescription>
          </DialogHeader>
          <Label htmlFor="action-reason">原因</Label>
          <Textarea
            id="action-reason"
            value={reason}
            maxLength={2000}
            disabled={busy}
            onChange={e => setReason(e.target.value)}
            className="min-h-28 text-base"
          />
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setAction(null)}
            >
              返回
            </Button>
            <Button
              disabled={busy || !reason.trim()}
              onClick={() => void submit()}
            >
              {busy ? "處理中…" : "確認取消"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
function OrderContent({ id }: { id: number }) {
  const utils = trpc.useUtils();
  const order = trpc.mall.order.useQuery(
    { id },
    { refetchOnWindowFocus: true, staleTime: 0 }
  );
  const paymentInfo = trpc.mall.paymentInfo.useQuery(
    { orderId: id },
    { enabled: !!order.data, staleTime: 0, refetchOnWindowFocus: true }
  );
  const refresh = async () => {
    await Promise.all([
      order.refetch(),
      paymentInfo.refetch(),
      utils.mall.orders.invalidate(),
    ]);
  };
  if (order.isLoading) return <Loading />;
  if (order.error)
    return (
      <ErrorState
        text="此訂單目前無法查看，請確認登入帳號或重新載入。"
        retry={() => void order.refetch()}
      />
    );
  if (!order.data) return <Notice>找不到此訂單。</Notice>;
  const data = order.data;
  return (
    <>
      <section className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h2 className="break-all text-xl font-semibold">{data.orderNo}</h2>
            <p className="text-sm text-muted-foreground">
              成立時間：{dateText(data.createdAt)}
            </p>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{orderLabel[data.status]}</Badge>
              <Badge variant="outline">
                {paymentLabel[data.paymentStatus]}
              </Badge>
            </div>
          </div>
          <div className="space-y-2 sm:text-right">
            <p className="text-sm">商品訂單金額</p>
            <p className="mall-price text-2xl font-bold">
              {money(data.amount)}
            </p>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={order.isFetching || paymentInfo.isFetching}
              onClick={() => void refresh()}
            >
              更新訂單狀態
            </Button>
          </div>
        </div>
        {data.expiresAt && (
          <Notice><UiText id="copy.33b95b0f18b7b20803cf" fallback={"商品款付款期限（不適用客服補款）："} />{dateText(data.expiresAt)}
          </Notice>
        )}
      </section>
      <FeeNotice />
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">付款與憑證</h2>
        {paymentInfo.isLoading ? (
          <Loading text="取得轉帳資訊中…" />
        ) : paymentInfo.error ? (
          <ErrorState
            text="目前無法取得轉帳資訊，請勿使用未確認帳號付款。"
            retry={() => void paymentInfo.refetch()}
          />
        ) : (
          paymentInfo.data && (
            <>
              <BankDetails bank={paymentInfo.data.bankInfo} />
              <div className="grid items-start gap-4 md:grid-cols-2">
                {paymentInfo.data.payments.map(payment => (
                  <PaymentProof
                    key={payment.id}
                    order={data}
                    payment={payment}
                    refresh={refresh}
                  />
                ))}
              </div>
              {paymentInfo.data.payments.length === 0 && (
                <Notice warning><UiText id="copy.49e924d0eebc553badb8" fallback={"目前尚無可處理款項，請聯絡客服確認。"} /></Notice>
              )}
            </>
          )
        )}
      </section>
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">配送與另計費用</h2>
        {data.groups.map(group => (
          <FulfillmentGroup
            key={group.id}
            group={group}
            orderOpen={data.status === "OPEN"}
            refresh={refresh}
          />
        ))}
        {data.groups.length === 0 && (
          <Notice><UiText id="copy.dc55868dc7b596750407" fallback={"目前尚無配送安排，請稍後更新訂單或聯絡客服。"} /></Notice>
        )}
      </section>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-xl font-semibold">會員與收件資料</h2>
          {data.memberSnapshot && (
            <p>
              會員：{data.memberSnapshot.name || "姓名未提供"} ·{" "}
              {data.memberSnapshot.memberNo || "RP 號未提供"}（成立時資料）
            </p>
          )}
          {data.recipientSnapshot ? (
            <>
              <p>{data.recipientSnapshot.name}</p>
              <p>{data.recipientSnapshot.phone}</p>
              <p className="break-words leading-relaxed">
                {data.recipientSnapshot.address}
              </p>
            </>
          ) : data.groups.some(group => group.deliveryMode === "DIRECT_TW") ? (
            <p><UiText id="copy.1fc7f6e7a569279ab7f7" fallback={"直送收件資料未提供，請聯絡客服確認。"} /></p>
          ) : (
            <p><UiText id="copy.b048909f46cc636273b3" fallback={"送倉配送，無台灣收件資料；指定倉詳見各配送組。"} /></p>
          )}
        </section>
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-xl font-semibold">發票資料</h2>
          <p>
            {data.invoiceSnapshot.type === "COMPANY" ? "企業發票" : "個人發票"}
            ・{invoiceLabel[data.invoiceStatus]}
          </p>
          {data.invoiceSnapshot.taxId && (
            <p>統編：{data.invoiceSnapshot.taxId}</p>
          )}
          {data.invoiceSnapshot.invoiceTitle && (
            <p>抬頭：{data.invoiceSnapshot.invoiceTitle}</p>
          )}
          {data.invoiceSnapshot.buyerName && (
            <p>發票買方姓名：{data.invoiceSnapshot.buyerName}</p>
          )}
          {data.invoiceSnapshot.email && (
            <p className="break-all">Email：{data.invoiceSnapshot.email}</p>
          )}
          {data.invoiceStatus === "ISSUED" && data.invoiceNumber && (
            <>
              <p className="font-medium">發票號碼：{data.invoiceNumber}</p>
              <Button asChild variant="outline" className="min-h-11">
                <Link href="/dashboard/invoices">查看發票紀錄</Link>
              </Button>
            </>
          )}
        </section>
      </div>
      {data.customerNote && (
        <section className={`${panelClass} mall-customer-note space-y-2`}>
          <h2 className="text-xl font-semibold">訂單備註</h2>
          <p className="whitespace-pre-wrap break-words">{data.customerNote}</p>
          <p className="text-sm text-muted-foreground">
            成立時備註，無法編輯。
          </p>
        </section>
      )}
      <OrderActions order={data} refresh={refresh} />
      {data.events.length > 0 && (
        <section className={`${panelClass} space-y-4`}>
          <h2 className="text-xl font-semibold">訂單動態</h2>
          <ol className="space-y-4">
            {data.events.map(event => (
              <li key={event.id} className="border-l-2 border-primary/20 pl-4">
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                  {event.message}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {dateText(event.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
export default function OrderDetail() {
  const [, params] = useRoute<{ id: string }>("/mall/orders/:id");
  const id = routeId(params?.id);
  return (
    <MallShell title="採購訂單詳情" back="/mall/orders">
      <MallAccountGate>
        {id === null ? (
          <Notice warning><UiText id="copy.467401671e5e42259c72" fallback={"找不到此訂單，請返回訂單列表。"} /></Notice>
        ) : (
          <OrderContent key={id} id={id} />
        )}
      </MallAccountGate>
    </MallShell>
  );
}
