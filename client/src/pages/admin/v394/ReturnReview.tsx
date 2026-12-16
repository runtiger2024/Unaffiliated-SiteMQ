import { UiText } from "@/components/UiText";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  assertCanRecordRefund,
  mallAdminInputs,
  sumTwd,
  type MallAdminOrderDTO,
  type MallReturnDTO,
} from "@shared/mall";
import {
  errorMessage,
  returnLabels,
  money,
  dateTime,
  safeRestockIds,
  selectedItemIds,
  returnReceiveBlock,
  returnRefundReceiptBlock,
} from "./helpers";
import { Field, Check, Info, actionClass } from "./ui";

export function ReturnReview({
  order,
  request,
  refresh,
}: {
  order: MallAdminOrderDTO;
  request: MallReturnDTO;
  refresh: () => Promise<void>;
}) {
  const [mode, setMode] = useState<
    "approve" | "reject" | "receive" | "refund" | null
  >(null);
  const [reason, setReason] = useState("");
  const [received, setReceived] = useState<number[]>([]);
  const [restock, setRestock] = useState<number[]>([]);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [refundedAt, setRefundedAt] = useState("");
  const [note, setNote] = useState("");
  const review = trpc.mallAdmin.reviewReturn.useMutation({
    onSuccess: async () => {
      toast.success("申請審核／退貨實收已記錄");
      setMode(null);
      setReason("");
      setReceived([]);
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const refund = trpc.mallAdmin.recordRefund.useMutation({
    onSuccess: async () => {
      toast.success("人工退款紀錄已儲存");
      setMode(null);
      setRestock([]);
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const busy = review.isPending || refund.isPending;
  const receivable = order.items.filter(
    i => i.fulfilledAt && !i.receivedBackAt && !i.restockedAt
  );
  const shippedCount = order.items.filter(i => i.fulfilledAt).length;
  const receivedCount = order.items.filter(i => i.fulfilledAt && i.receivedBackAt).length;
  const receiveBlocked = order.status !== "RETURN_REQUESTED" || !!returnReceiveBlock(request.status, receivable.length);
  const refundBlocked = returnRefundReceiptBlock(order);
  const restockable = safeRestockIds(order);
  const approvedPaid = sumTwd(
    order.payments.filter(p => p.status === "APPROVED").map(p => p.amount)
  );
  const toggle = (ids: number[], id: number, checked: boolean) =>
    checked ? [...ids.filter(x => x !== id), id] : ids.filter(x => x !== id);
  return (
    <Card className="min-w-0 rounded-2xl">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">
            取消／退貨申請 #{request.id}
          </CardTitle>
          <Badge variant="secondary">{returnLabels[request.status]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="whitespace-pre-wrap break-words text-base leading-7">
          {request.reason}
        </p>
        <p className="text-sm text-muted-foreground">
          申請時間：{dateTime(request.requestedAt)}
        </p>
        {request.reviewReason && (
          <p className="whitespace-pre-wrap break-words text-sm">
            審核理由：{request.reviewReason}
          </p>
        )}
        {request.receivedAt && (
          <p className="text-sm">
            {receivable.length ? "已登記實收時間：" : "全部退貨實收時間："}{dateTime(request.receivedAt)}
          </p>
        )}
        {["APPROVED", "RECEIVED"].includes(request.status) && shippedCount > 0 && (
          <p className="text-sm leading-6">
            退貨實收進度：{receivedCount}／{shippedCount} 個已出貨品項。
            {receivable.length > 0 ? "可依實際到貨分次登記，尚未全部收齊前不可退款。" : "已全部實收。"}
          </p>
        )}
        {request.refundedAmount && (
          <Info title="已登記銀行退款">
            <p>
              {money(request.refundedAmount)} · {dateTime(request.refundedAt)}
            </p>
            <p className="break-all">銀行交易參考：{request.bankReference}</p>
          </Info>
        )}
        <div className="flex flex-wrap gap-3">
          {request.status === "REQUESTED" && (
            <>
              <Button
                className={actionClass}
                disabled={busy}
                onClick={() => setMode("approve")}
              >
                核准申請
              </Button>
              <Button
                variant="outline"
                className={actionClass}
                disabled={busy}
                onClick={() => setMode("reject")}
              >
                拒絕申請
              </Button>
            </>
          )}
          {!receiveBlocked && (
            <Button
              variant="outline"
              className={actionClass}
              disabled={busy}
              onClick={() => setMode("receive")}
            >
              {receivedCount > 0 ? "繼續登記實收退貨" : "登記實收退貨"}
            </Button>
          )}
          {["APPROVED", "RECEIVED"].includes(request.status) &&
            !request.refundedAmount &&
            !request.bankReference && (
              <Button
                className={actionClass}
                disabled={busy || !!refundBlocked}
                onClick={() => setMode("refund")}
              >
                登記人工銀行退款
              </Button>
            )}
        </div>
        {refundBlocked && ["APPROVED", "RECEIVED"].includes(request.status) && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">
            {refundBlocked}
          </p>
        )}
        {mode && mode !== "refund" && (
          <form
            className="space-y-4 rounded-xl border p-4"
            onSubmit={event => {
              event.preventDefault();
              try {
                if (mode === "receive" && receiveBlocked) throw new Error("請重新讀取退貨品項後再登記實收");
                if (mode !== "receive" && request.status !== "REQUESTED") throw new Error("此筆退貨申請已審核，請重新讀取");
                const receivedItemIds =
                  mode === "receive"
                    ? selectedItemIds(
                        received,
                        receivable.map(i => i.id)
                      )
                    : undefined;
                review.mutate(
                  mallAdminInputs.reviewReturn.parse({
                    returnId: request.id,
                    approved: mode !== "reject",
                    reason,
                    receivedItemIds,
                  })
                );
              } catch (error) {
                toast.error(errorMessage(error));
              }
            }}
          >
            <fieldset disabled={busy} className="space-y-3">
              <legend className="mb-2 font-semibold">
                {mode === "receive"
                  ? "確認已實際收到的退貨品項"
                  : mode === "approve"
                    ? "核准取消／退貨申請"
                    : "拒絕取消／退貨申請"}
              </legend>
              <Field
                label="審核／實收說明"
                required
                multiline
                value={reason}
                onChange={setReason}
              />
              {mode === "receive" &&
                receivable.map(item => (
                  <Check
                    key={item.id}
                    label={`${item.snapshot.productName} · ${item.snapshot.skuCode} · ${item.quantity} 件已實收`}
                    checked={received.includes(item.id)}
                    onChange={checked =>
                      setReceived(current => toggle(current, item.id, checked))
                    }
                  />
                ))}
            </fieldset>
            <p className="text-sm leading-6 text-muted-foreground"><UiText id="copy.dca16016fadfd8259156" fallback={"核准申請不代表已退款。已出貨商品須實際收回，才可登記回庫。"} /></p>
            <div className="flex flex-wrap gap-3">
              <Button
                type="submit"
                className={actionClass}
                disabled={busy || (mode === "receive" && !received.length)}
              >
                確認記錄
              </Button>
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={busy}
                onClick={() => setMode(null)}
              >
                取消
              </Button>
            </div>
          </form>
        )}
        {mode === "refund" && (
          <form
            className="space-y-4 rounded-xl border p-4"
            onSubmit={event => {
              event.preventDefault();
              try {
                if (refundBlocked) throw new Error(refundBlocked);
                const parsed = mallAdminInputs.recordRefund.parse({
                  returnId: request.id,
                  amount,
                  bankReference: reference,
                  refundedAt: refundedAt
                    ? new Date(refundedAt).toISOString()
                    : "",
                  note: note.trim() || undefined,
                  restockItemIds: restock.length
                    ? selectedItemIds(restock, restockable)
                    : undefined,
                });
                assertCanRecordRefund({
                  returnStatus: request.status,
                  amount: parsed.amount,
                  approvedPaidAmount: approvedPaid,
                  existingRefundedAmount: request.refundedAmount,
                  bankReference: request.bankReference,
                });
                refund.mutate(parsed);
              } catch (error) {
                toast.error(errorMessage(error));
              }
            }}
          >
            <Info title="人工銀行退款紀錄">
              <p><UiText id="copy.0ce51e376640055c68f7" fallback={"請先完成銀行退款，再登記金額與交易參考。本操作不會自動從銀行退款，不可超過已核准實收"} />{" "}
                {money(approvedPaid)}。
              </p>
              <p><UiText id="copy.d7e9a3746008a6926343" fallback={"已開發票須先於商城財務入口完成整張作廢確認；折讓不代表整單作廢。不論是否勾選回庫，退款完成後原送倉包裹均不可再集運。"} /></p>
            </Info>
            <fieldset disabled={busy} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="退款金額（TWD）"
                  required
                  value={amount}
                  onChange={setAmount}
                />
                <Field
                  label="銀行交易參考"
                  required
                  value={reference}
                  onChange={setReference}
                />
                <Field
                  label="實際退款時間（本地時間）"
                  type="datetime-local"
                  required
                  value={refundedAt}
                  onChange={setRefundedAt}
                />
              </div>
              <Field
                label="退款備註（可選）"
                multiline
                value={note}
                onChange={setNote}
              />
              <div>
                <h4 className="font-medium"><UiText id="copy.9692c05f049af0c1ba6a" fallback={"本次確認回庫品項（可不選）"} /></h4>
                <p className="mt-1 text-sm leading-6 text-muted-foreground"><UiText id="copy.54d3dea7305ecb128638" fallback={"僅列未出貨或已實收退貨、且尚未釋放／回庫的品項；回庫不會重複增加庫存。"} /></p>
                {order.items
                  .filter(item => restockable.includes(item.id))
                  .map(item => (
                    <Check
                      key={item.id}
                      label={`${item.snapshot.productName} · ${item.snapshot.skuCode} · ${item.quantity} 件回庫`}
                      checked={restock.includes(item.id)}
                      onChange={checked =>
                        setRestock(current => toggle(current, item.id, checked))
                      }
                    />
                  ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" className={actionClass} disabled={busy}>
                {refund.isPending ? "儲存中…" : "確認已退款並儲存紀錄"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={busy}
                onClick={() => setMode(null)}
              >
                取消
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
