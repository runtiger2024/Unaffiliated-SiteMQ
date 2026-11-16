import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  mallAdminInputs,
  type MallAdminOrderDTO,
  type MallFulfillmentGroupDTO,
} from "@shared/mall";
import {
  fulfillBlock,
  completeBlock,
  groupLabels,
  extraLabels,
  money,
  dateTime,
  selectedItemIds,
  errorMessage,
} from "./helpers";
import { Field, Check, Info, actionClass } from "./ui";

export function FulfillmentGroup({
  order,
  group,
  refresh,
}: {
  order: MallAdminOrderDTO;
  group: MallFulfillmentGroupDTO;
  refresh: () => Promise<void>;
}) {
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [tracking, setTracking] = useState("");
  const [carrier, setCarrier] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [fulfillOpen, setFulfillOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const quote = trpc.mallAdmin.quoteExtraCharge.useMutation({
    onSuccess: async () => {
      toast.success("報價已送出，待客戶同意");
      setQuoteOpen(false);
      setAmount("");
      setDescription("");
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const fulfill = trpc.mallAdmin.fulfill.useMutation({
    onSuccess: async () => {
      toast.success("配送追蹤已記錄");
      setFulfillOpen(false);
      setSelected([]);
      setTracking("");
      setCarrier("");
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const complete = trpc.mallAdmin.completeGroup.useMutation({
    onSuccess: async () => {
      toast.success("配送批次已結案");
      setCompleteOpen(false);
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const busy = quote.isPending || fulfill.isPending || complete.isPending;
  const block = fulfillBlock(order, group);
  const completeReason = completeBlock(order, group);
  const pending = group.items.filter(
    item => !item.fulfilledAt && !item.reservationReleasedAt
  );
  const canQuote =
    order.status === "OPEN" &&
    group.deliveryMode === "DIRECT_TW" &&
    !["FULFILLED", "COMPLETED", "CANCELLED"].includes(group.status) &&
    !["ACCEPTED", "PAID", "NOT_REQUIRED"].includes(group.extraChargeStatus);
  const toggle = (id: number, checked: boolean) =>
    setSelected(current =>
      checked
        ? [...current.filter(x => x !== id), id]
        : current.filter(x => x !== id)
    );
  return (
    <Card className="min-w-0 rounded-2xl">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-lg">
            批次 {group.id} ·{" "}
            {group.deliveryMode === "WAREHOUSE" ? "送指定倉庫" : "直送台灣"}
          </CardTitle>
          <Badge variant="secondary">{groupLabels[group.status]}</Badge>
        </div>
        <p className="break-words text-sm text-muted-foreground">
          {group.warehouseSnapshot.name} · {group.warehouseSnapshot.code} ·{" "}
          {group.saleMode === "PREORDER" ? "預購" : "現貨"}
          {group.batchKey ? ` · ${group.batchKey}` : ""}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <Info
          title={
            group.deliveryMode === "WAREHOUSE" ? "送倉收件資料" : "台灣收件資料"
          }
        >
          {group.deliveryMode === "WAREHOUSE" ? (
            <>
              <p>
                {group.warehouseSnapshot.recipient} ·{" "}
                {group.warehouseSnapshot.phone}
              </p>
              <p className="whitespace-pre-wrap">
                {group.warehouseSnapshot.postalCode}{" "}
                {group.warehouseSnapshot.address}
              </p>
              <p>建立會員預報後，須由倉庫實際掃碼才入庫；後續集運另計。</p>
            </>
          ) : (
            <>
              <p>
                {group.recipientSnapshot.name} · {group.recipientSnapshot.phone}
              </p>
              <p className="whitespace-pre-wrap">
                {group.recipientSnapshot.address}
              </p>
              <p>售價已含物流；偏遠、上樓、組裝另行報價，不重收已含運費。</p>
            </>
          )}
        </Info>
        <div className="space-y-3">
          {group.items.map(item => (
            <div
              key={item.id}
              className="flex items-start gap-3 rounded-xl border p-3"
            >
              {item.snapshot.imageUrl && (
                <img
                  src={item.snapshot.imageUrl}
                  alt={item.snapshot.productName}
                  className="h-16 w-16 shrink-0 rounded-lg object-contain"
                  loading="lazy"
                />
              )}
              <div className="min-w-0 space-y-1 text-sm leading-6">
                <p className="break-words font-semibold">
                  {item.snapshot.productName}
                </p>
                <p className="break-words">
                  {[
                    item.snapshot.color,
                    item.snapshot.size,
                    item.snapshot.style,
                  ]
                    .filter(Boolean)
                    .join("／") || "標準規格"}{" "}
                  · {item.quantity} 件 · {money(item.lineTotal)}
                </p>
                <p>
                  {item.saleMode === "PREORDER"
                    ? `預購交期 ${item.leadTimeDays} 天`
                    : "現貨"}
                </p>
                <p>
                  {item.fulfilledAt
                    ? `已配送 ${dateTime(item.fulfilledAt)}`
                    : item.reservationReleasedAt
                      ? "已釋放預留"
                      : "尚未配送"}
                  {item.packageId ? ` · 預報編號 ${item.packageId}` : ""}
                </p>
              </div>
            </div>
          ))}
        </div>
        {group.trackingNumber && (
          <p className="break-all text-sm leading-6">
            最近配送追蹤：{group.carrier || "未提供承運商"} ·{" "}
            {group.trackingNumber}
          </p>
        )}
        {group.deliveryMode === "DIRECT_TW" && (
          <section className="space-y-3 rounded-xl bg-primary/5 p-4">
            <h3 className="font-semibold">
              客服附加費 · {extraLabels[group.extraChargeStatus]}
            </h3>
            {group.quotes.length ? (
              group.quotes.map(q => (
                <div
                  key={q.id}
                  className="space-y-1 border-b border-primary/10 pb-3 text-sm leading-6"
                >
                  <p>
                    第 {q.revision} 版 · {money(q.amount)} ·{" "}
                    {q.status === "ACCEPTED"
                      ? "客戶已同意"
                      : q.status === "SUPERSEDED"
                        ? "已被新報價取代"
                        : "待客戶同意"}
                  </p>
                  <p className="whitespace-pre-wrap break-words">
                    {q.description}
                  </p>
                  {q.acceptedAt && <p>同意時間：{dateTime(q.acceptedAt)}</p>}
                  {order.payments
                    .filter(p => p.quoteId === q.id)
                    .map(p => (
                      <p key={p.id}>
                        補款：
                        {p.status === "APPROVED"
                          ? "已核准"
                          : p.status === "REVIEWING"
                            ? "待核款"
                            : "尚未核准"}
                      </p>
                    ))}
                </div>
              ))
            ) : (
              <p className="text-sm">
                尚未報價；未知費用不視為零。無附加費也須明確報價 0
                元，由客戶同意。
              </p>
            )}
            {canQuote && (
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={busy}
                onClick={() => setQuoteOpen(value => !value)}
              >
                {quoteOpen ? "收起報價" : "提出／更新附加費報價"}
              </Button>
            )}
            {quoteOpen && canQuote && (
              <form
                className="space-y-4"
                onSubmit={event => {
                  event.preventDefault();
                  try {
                    quote.mutate(
                      mallAdminInputs.quoteExtraCharge.parse({
                        groupId: group.id,
                        amount,
                        description,
                      })
                    );
                  } catch (error) {
                    toast.error(errorMessage(error));
                  }
                }}
              >
                <Field
                  label="附加費（TWD，可明確填 0）"
                  value={amount}
                  onChange={setAmount}
                  required
                  disabled={busy}
                />
                <Field
                  label="費用說明與範圍"
                  value={description}
                  onChange={setDescription}
                  required
                  multiline
                  disabled={busy}
                />
                <Button type="submit" className={actionClass} disabled={busy}>
                  確認送出報價
                </Button>
              </form>
            )}
          </section>
        )}
        {block && pending.length > 0 && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">
            {block}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            className={actionClass}
            disabled={busy || !!block || !pending.length}
            onClick={() => setFulfillOpen(value => !value)}
          >
            登記配送／分批出貨
          </Button>
          <Button
            variant="outline"
            className={actionClass}
            disabled={busy || !!completeReason}
            onClick={() => setCompleteOpen(true)}
          >
            配送結案
          </Button>
        </div>
        {fulfillOpen && !block && (
          <form
            className="space-y-4 rounded-xl border border-primary/20 p-4"
            onSubmit={event => {
              event.preventDefault();
              try {
                const itemIds = selectedItemIds(
                  selected,
                  pending.map(i => i.id)
                );
                fulfill.mutate(
                  mallAdminInputs.fulfill.parse({
                    groupId: group.id,
                    trackingNumber: tracking,
                    carrier: carrier.trim() || undefined,
                    itemIds,
                  })
                );
              } catch (error) {
                toast.error(errorMessage(error));
              }
            }}
          >
            <fieldset disabled={busy} className="space-y-3">
              <legend className="mb-2 font-semibold">
                選擇本批配送品項（依訂單品項整筆配送）
              </legend>
              {pending.map(item => (
                <Check
                  key={item.id}
                  label={`${item.snapshot.productName} · ${item.snapshot.skuCode} · ${item.quantity} 件`}
                  checked={selected.includes(item.id)}
                  onChange={checked => toggle(item.id, checked)}
                />
              ))}
              <Field
                label="物流單號"
                required
                value={tracking}
                onChange={setTracking}
              />
              <Field
                label="承運商（可選）"
                value={carrier}
                onChange={setCarrier}
              />
            </fieldset>
            <div className="flex flex-wrap gap-3">
              <Button
                type="submit"
                className={actionClass}
                disabled={busy || !selected.length}
              >
                {fulfill.isPending ? "處理中…" : "確認登記配送"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={busy}
                onClick={() => setFulfillOpen(false)}
              >
                取消
              </Button>
            </div>
          </form>
        )}
        {completeOpen && !completeReason && (
          <div className="space-y-3 rounded-xl border p-4">
            <p>確認此批次全部配送已完成，並結案？</p>
            <div className="flex gap-3">
              <Button
                className={actionClass}
                disabled={busy}
                onClick={() => complete.mutate({ groupId: group.id })}
              >
                確認結案
              </Button>
              <Button
                variant="outline"
                className={actionClass}
                disabled={busy}
                onClick={() => setCompleteOpen(false)}
              >
                返回
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
