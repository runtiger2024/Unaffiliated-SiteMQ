import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import type { MallAdminOrderDTO } from "@shared/mall";
import { twdToCents } from "@shared/mall";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PaymentReview } from "./PaymentReview";
import { FulfillmentGroup } from "./FulfillmentGroup";
import {
  orderLabels,
  paymentLabels,
  invoiceLabels,
  invoiceBlock,
  money,
  dateTime,
} from "./helpers";
import { Loading, Failure, Info, actionClass } from "./ui";

export function OrderDetail({ id, back }: { id: number; back: () => void }) {
  const utils = trpc.useUtils();
  const query = trpc.mallAdmin.order.useQuery({ id });
  const refresh = async () => {
    await Promise.all([
      utils.mallAdmin.order.invalidate({ id }),
      utils.mallAdmin.orders.invalidate(),
      utils.mallAdmin.pendingPaymentCount.invalidate(),
    ]);
  };
  return (
    <div className="space-y-5">
      <Button variant="outline" className={actionClass} onClick={back}>
        返回訂單列表
      </Button>
      {query.isLoading ? (
        <Loading label="載入訂單詳情" />
      ) : query.error ? (
        <Failure
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : query.data ? (
        <OrderDetailView order={query.data} refresh={refresh} />
      ) : null}
    </div>
  );
}
export function OrderDetailView({
  order,
  refresh,
}: {
  order: MallAdminOrderDTO;
  refresh: () => Promise<void>;
}) {
  const [invoiceConfirm, setInvoiceConfirm] = useState(false);
  const invoiceMutation = trpc.mallAdmin.issueInvoice.useMutation({
    onSuccess: async result => {
      if (result.status === "ISSUED" && result.invoiceNumber)
        toast.success(`發票已開立：${result.invoiceNumber}`);
      else if (result.status === "ERROR")
        toast.error("發票開立失敗，請確認設定與錯誤紀錄後再試");
      else toast.info("已更新發票處理狀態，請重新查看結果");
      setInvoiceConfirm(false);
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const invoiceReason = invoiceBlock(order);
  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <h2 className="break-all text-xl font-bold">{order.orderNo}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{orderLabels[order.status]}</Badge>
          <Badge
            variant={
              order.paymentStatus === "REVIEWING" ? "destructive" : "secondary"
            }
          >
            {paymentLabels[order.paymentStatus]}
          </Badge>
          <span className="font-semibold">{money(order.amount)}</span>
        </div>
        <p className="text-sm leading-6 text-muted-foreground">
          成立：{dateTime(order.createdAt)} · 付款期限：
          {order.expiresAt ? dateTime(order.expiresAt) : "未啟用自動到期"}
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-2">
        <MemberCard userId={order.userId} />
        <Info title="此訂單收件人（與購買會員分開）">
          <p>
            {order.recipientSnapshot.name} · {order.recipientSnapshot.phone}
          </p>
          <p className="whitespace-pre-wrap">
            {order.recipientSnapshot.address}
          </p>
        </Info>
      </div>
      {order.customerNote && (
        <Info title="客戶訂單備註">
          <p className="whitespace-pre-wrap">{order.customerNote}</p>
        </Info>
      )}
      <section className="space-y-4">
        <h3 className="text-lg font-semibold">全額款項與附加費補款</h3>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {order.payments.map(payment => (
            <PaymentReview
              key={`${payment.id}-${payment.status}`}
              payment={payment}
              refresh={refresh}
            />
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <h3 className="text-lg font-semibold">配送分組與追蹤</h3>
        {order.groups.map(group => (
          <FulfillmentGroup
            key={`${group.id}-${group.status}-${group.quoteRevision}-${group.extraChargeStatus}`}
            order={order}
            group={group}
            refresh={refresh}
          />
        ))}
      </section>
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-lg">商城發票</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">種類／狀態</dt>
              <dd>
                {order.invoiceSnapshot.type === "COMPANY"
                  ? "公司發票"
                  : "個人發票"}{" "}
                · {invoiceLabels[order.invoiceStatus]}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">發票號碼</dt>
              <dd>{order.invoiceNumber || "尚未開立"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">統編／抬頭</dt>
              <dd className="break-words">
                {order.invoiceSnapshot.taxId || "不適用"} ·{" "}
                {order.invoiceSnapshot.invoiceTitle || "不適用"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">發票電子郵件</dt>
              <dd className="break-all">
                {order.invoiceSnapshot.email || "未提供"}
              </dd>
            </div>
          </dl>
          <Button
            className={actionClass}
            disabled={(!!invoiceReason && !["ISSUING", "ERROR"].includes(order.invoiceStatus)) || invoiceMutation.isPending}
            onClick={() => setInvoiceConfirm(true)}
          >
            {["ISSUING", "ERROR"].includes(order.invoiceStatus) ? "查詢原商城發票（不重送開立）" : "開立商城發票"}
          </Button>
          {invoiceReason && (
            <p className="text-sm leading-6 text-muted-foreground">
              {invoiceReason}
            </p>
          )}
          {invoiceConfirm && (!invoiceReason || ["ISSUING", "ERROR"].includes(order.invoiceStatus)) && (
            <div className="space-y-3 rounded-xl border p-4">
              <p className="text-sm leading-6">
                確認款項已核准且發票資料正確後送出。以回傳的實際發票狀態為準，不重複開票。
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  className={actionClass}
                  disabled={invoiceMutation.isPending}
                  onClick={() => invoiceMutation.mutate({ orderId: order.id })}
                >
                  {["ISSUING", "ERROR"].includes(order.invoiceStatus) ? "確認查詢" : "確認開立"}
                </Button>
                <Button
                  variant="outline"
                  className={actionClass}
                  disabled={invoiceMutation.isPending}
                  onClick={() => setInvoiceConfirm(false)}
                >
                  取消
                </Button>
              </div>
            </div>
          )}
          {order.invoiceStatus !== "NONE" && <MallInvoiceFinance order={order} refresh={refresh} />}
        </CardContent>
      </Card>
      <details className="rounded-2xl border bg-card text-card-foreground">
        <summary className="cursor-pointer px-5 py-4 font-semibold">
          訂單操作紀錄（{order.events.length}）
        </summary>
        <ol className="space-y-4 px-5 pb-5">
          {order.events.map(event => (
            <li key={event.id} className="border-l-2 border-primary/20 pl-4">
              <p className="whitespace-pre-wrap break-words text-sm leading-6">
                {event.message}
              </p>
              <time className="text-sm text-muted-foreground">
                {dateTime(event.createdAt)}
              </time>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
export function MallInvoiceFinance({ order, refresh }: { order: MallAdminOrderDTO; refresh: () => Promise<void> }) {
  const query = trpc.admin.invoices.mallState.useQuery({ orderId: order.id });
  const [mode, setMode] = useState<"void" | "allowance" | null>(null);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const done = async () => { setMode(null); await Promise.all([refresh(), query.refetch()]); };
  const voidMutation = trpc.admin.invoices.void.useMutation({
    onSuccess: async result => { result.success ? toast.success("發票已確認作廢") : toast.info("作廢未確認成功；保留已開立狀態，請查詢原發票結果"); await done(); },
    onError: async error => { toast.error(error.message); await query.refetch(); },
  });
  const allowanceMutation = trpc.admin.invoices.allowance.useMutation({
    onSuccess: async result => { result.success ? toast.success("折讓已確認；請依財務紀錄核對") : toast.info("折讓結果待確認；不重複送出折讓"); await done(); },
    onError: async error => { toast.error(error.message); await query.refetch(); },
  });
  const busy = voidMutation.isPending || allowanceMutation.isPending;
  const data = query.data;
  const submit = () => {
    if (!data?.invoiceId || !reason.trim()) { toast.error("請填寫財務處理原因並重新載入發票"); return; }
    if (data.revision !== order.revision) { toast.error("訂單已更新，請重新載入後再處理"); void done(); return; }
    const identity = { orderId: order.id, expectedRevision: data.revision };
    if (mode === "void") voidMutation.mutate({ id: data.invoiceId, reason: reason.trim(), ...identity });
    else if (mode === "allowance") {
      try {
        const cents = twdToCents(amount);
        if (cents <= 0 || cents % 100 !== 0) throw new Error("折讓金額須為正整數新台幣");
        const total = cents / 100;
        allowanceMutation.mutate({ invoiceId: data.invoiceId, reason: reason.trim(), ...identity, items: [{ description: reason.trim(), quantity: 1, unitPrice: total, amount: total }] });
      } catch (error) { toast.error(error instanceof Error ? error.message : "金額無效"); }
    }
  };
  return <section className="space-y-3 rounded-xl border p-4" aria-label="商城發票受控財務處理">
    <h4 className="font-semibold">財務處理</h4>
    {query.isLoading ? <p role="status">載入財務狀態…</p> : query.error ? <Failure message={query.error.message} retry={() => void query.refetch()} /> : data && <>
      <p className="text-sm leading-6">已確認折讓：{money(data.confirmedAllowanceAmount)}。折讓不等於整單作廢；結果不明時只查詢原申請，不重送。</p>
      {data.voidState && <p className="text-sm">作廢處理狀態：{data.voidState}</p>}
      {data.invoiceId && data.invoiceStatus === "ISSUED" && <div className="flex flex-wrap gap-3">
        <Button className={actionClass} variant="outline" disabled={busy} onClick={() => setMode("void")}>{["PENDING", "UNKNOWN"].includes(data.voidState ?? "") ? "查詢作廢結果" : "申請整張作廢"}</Button>
        <Button className={actionClass} variant="outline" disabled={busy || (!!data.voidState && data.voidState !== "FAILED")} onClick={() => setMode("allowance")}>折讓／查詢原折讓</Button>
      </div>}
      {mode && <div className="space-y-3">
        <label className="block text-sm">{mode === "void" ? "作廢原因" : "折讓原因／品項說明"}<Textarea value={reason} onChange={e => setReason(e.target.value)} disabled={busy} maxLength={2000} /></label>
        {mode === "allowance" && <label className="block text-sm">折讓金額（新台幣整數）<Input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} /></label>}
        <p className="text-sm leading-6">確認後送出受控財務申請。同一折讓須填相同原因與金額查詢；不明結果不會重新開立。</p>
        <div className="flex gap-3"><Button className={actionClass} disabled={busy || !reason.trim()} onClick={submit}>確認財務處理</Button><Button className={actionClass} variant="outline" disabled={busy} onClick={() => setMode(null)}>取消財務處理</Button></div>
      </div>}
    </>}
  </section>;
}
function MemberCard({ userId }: { userId: number | null }) {
  const query = trpc.admin.users.getById.useQuery(
    { id: userId ?? 1 },
    { enabled: userId !== null, retry: false }
  );
  return (
    <Info title="購買會員">
      {userId === null ? (
        <p>帳戶已移除；訂單與財務紀錄依規定保留。</p>
      ) : query.isLoading ? (
        <p role="status">載入會員資料…</p>
      ) : query.error ? (
        <>
          <p role="alert">會員資料無法載入：{query.error.message}</p>
          <Button
            variant="outline"
            className={actionClass}
            onClick={() => void query.refetch()}
          >
            重新載入會員
          </Button>
          <p>會員識別：{userId}</p>
        </>
      ) : query.data ? (
        <>
          <p>
            {query.data.name || "未提供姓名"} ·{" "}
            {query.data.memberNo || `會員識別 ${userId}`}
          </p>
          <p>{query.data.phone || "未提供電話"}</p>
          <p className="break-all">{query.data.email || "未提供電子郵件"}</p>
        </>
      ) : (
        <p>找不到會員資料 · 會員識別 {userId}</p>
      )}
    </Info>
  );
}
