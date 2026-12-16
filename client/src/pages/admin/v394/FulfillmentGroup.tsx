import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { useOrderWorkSafety } from "@/components/admin/workspace-12-order-safety";
import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { getUntypedClient } from "@trpc/client";
import { z } from "zod";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { useMallZeroFulfillment } from "../../mall/ZeroFulfillment";
import {
  mallItemProgressSchema,
  type MallItemProgressDTO,
  type MallItemProgressResultDTO,
  type MallItemProgressStatus,
} from "@shared/mallV397Lifecycle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  mallAdminInputs,
  twdToCents,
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
  useOrderWorkSafety(
    !!amount.trim() ||
      !!description.trim() ||
      !!tracking.trim() ||
      !!carrier.trim() ||
      selected.length > 0 ||
      completeOpen,
    busy
  );
  const block = fulfillBlock(order, group);
  const completeReason =
    completeBlock(order, group) || completionFactsBlock(group);
  const pending = group.items.filter(
    item =>
      !item.progress?.status && !item.fulfilledAt && !item.reservationReleasedAt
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
              <p>
                <UiText
                  id="copy.c803f4d44b54d743f8f2"
                  fallback={
                    "建立會員預報後，須由倉庫實際掃碼才入庫；後續集運另計。"
                  }
                />
              </p>
            </>
          ) : group.recipientSnapshot ? (
            <>
              <p>
                {group.recipientSnapshot.name} · {group.recipientSnapshot.phone}
              </p>
              <p className="whitespace-pre-wrap">
                {group.recipientSnapshot.address}
              </p>
              <p>
                <UiText
                  id="copy.a167d98173b0d0adb72e"
                  fallback={
                    "售價已含物流；偏遠、上樓、組裝另行報價，不重收已含運費。"
                  }
                />
              </p>
            </>
          ) : (
            <p role="alert" className="font-bold text-red-900">
              <UiText
                id="copy.cd5a09d3520e19783d60"
                fallback={
                  "直送台灣收件快照缺失，請聯絡客服核對；不猜填收件地址。"
                }
              />
            </p>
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
                <ItemProgressTimeline
                  progress={item.progress}
                  deliveryMode={item.deliveryMode}
                />
              </div>
            </div>
          ))}
        </div>
        <MallItemProgressActions
          key={group.id}
          order={order}
          group={group}
          refresh={refresh}
        />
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
                <AdminActionBar>
                  <Button type="submit" className={actionClass} disabled={busy}>
                    確認送出報價
                  </Button>
                </AdminActionBar>
              </form>
            )}
          </section>
        )}
        {block && pending.length > 0 && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">
            {block}
          </p>
        )}
        <AdminActionBar>
          {pending.length > 0 && (
            <Button
              className={actionClass}
              disabled={busy || !!block || !pending.length}
              onClick={() => setFulfillOpen(value => !value)}
            >
              <UiText
                id="copy.686a249525121c21b537"
                fallback={"歷史品項登記配送／分批出貨"}
              />
            </Button>
          )}
          <Button
            variant="outline"
            className={actionClass}
            disabled={busy || !!completeReason}
            onClick={() => setCompleteOpen(true)}
          >
            配送結案
          </Button>
        </AdminActionBar>
        {completeReason && (
          <p className="text-sm leading-6 text-muted-foreground">
            {completeReason}
          </p>
        )}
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
                <UiText
                  id="copy.39a6457c0aff685a49f2"
                  fallback={"選擇本批配送品項（依訂單品項整筆配送）"}
                />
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
            <AdminActionBar>
              <Button
                type="submit"
                className={actionClass}
                disabled={
                  busy ||
                  !selected.length ||
                  (group.deliveryMode === "WAREHOUSE" && selected.length !== 1)
                }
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
            </AdminActionBar>
          </form>
        )}
        {completeOpen && !completeReason && (
          <div className="space-y-3 rounded-xl border p-4">
            <p>
              <UiText
                id="copy.20b69816a197bd8bec3c"
                fallback={"確認此批次全部配送已完成，並結案？"}
              />
            </p>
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

export const progressLabels: Record<MallItemProgressStatus, string> = {
  ORDERED: "已下單",
  MAKING: "製作中",
  CHINA_IN_TRANSIT: "派送中（中國）",
  WAREHOUSE_ARRIVED: "已送達（物流倉）",
  DIRECT_TW_IN_TRANSIT: "直送台灣派送中",
  DELIVERED_TW: "台灣已送達",
};
const warehousePath = [
  "ORDERED",
  "MAKING",
  "CHINA_IN_TRANSIT",
  "WAREHOUSE_ARRIVED",
] as const;
const directPath = [
  "ORDERED",
  "MAKING",
  "DIRECT_TW_IN_TRANSIT",
  "DELIVERED_TW",
] as const;
const progressTimeFields = {
  ORDERED: "orderedAt",
  MAKING: "makingAt",
  CHINA_IN_TRANSIT: "chinaInTransitAt",
  WAREHOUSE_ARRIVED: "warehouseArrivedAt",
  DIRECT_TW_IN_TRANSIT: "directTwInTransitAt",
  DELIVERED_TW: "deliveredTwAt",
} as const;
function validTime(value: string | null | undefined): boolean {
  return (
    !!value &&
    /(Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(new Date(value).getTime())
  );
}
export function ItemProgressTimeline({
  progress,
  deliveryMode,
}: {
  progress?: MallItemProgressDTO | null;
  deliveryMode: MallFulfillmentGroupDTO["deliveryMode"];
}) {
  if (!progress?.status)
    return (
      <p className="text-muted-foreground">
        <UiText
          id="copy.b683ce2e12cbc356ff3a"
          fallback={
            "歷史貨態未提供；僅顯示既有配送紀錄，不推測製作、到倉或送達時間。"
          }
        />
      </p>
    );
  const path: readonly MallItemProgressStatus[] =
    deliveryMode === "WAREHOUSE" ? warehousePath : directPath;
  if (!path.includes(progress.status))
    return (
      <p role="alert" className="font-bold text-red-900">
        <UiText
          id="copy.e03fdadc97ff0a877b8d"
          fallback={"品項貨態與配送分支不一致，請重新載入核對。"}
        />
      </p>
    );
  return (
    <div className="space-y-2" aria-label="品項權威時間軸">
      <p className="font-semibold text-primary">
        目前：{progressLabels[progress.status]}
      </p>
      <ol className="space-y-1 border-l-2 border-primary/20 pl-3">
        {path.map(status => (
          <li key={status}>
            {progressLabels[status]} ·{" "}
            {progress[progressTimeFields[status]] ? (
              <time>{dateTime(progress[progressTimeFields[status]])}</time>
            ) : (
              "尚無時間證據"
            )}
          </li>
        ))}
      </ol>
      {deliveryMode === "WAREHOUSE" && (
        <>
          <p>
            物流倉實際掃碼入庫：
            {validTime(progress.warehouseScannedAt)
              ? dateTime(progress.warehouseScannedAt)
              : "尚無掃碼證據"}
          </p>
          <p className="text-muted-foreground">
            <UiText
              id="copy.459a1719532639663f47"
              fallback={
                "中國到倉 ≠ 掃碼入庫 ≠ 台灣收貨完成。入庫須由倉庫實際掃碼作業登記。"
              }
            />
          </p>
        </>
      )}
    </div>
  );
}
export function completionFactsBlock(
  group: MallFulfillmentGroupDTO
): string | null {
  if (!group.items.length) return "未提供完整品項事實，不可結案。";
  if (group.deliveryMode === "DIRECT_TW")
    return group.items.every(
      item =>
        item.progress?.status === "DELIVERED_TW" &&
        validTime(item.progress.directTwInTransitAt) &&
        validTime(item.progress.deliveredTwAt) &&
        !item.packageId
    )
      ? null
      : "直送須逐項具台灣派送與真正送達證據；歷史配送時間不等於送達。";
  return group.items.every(
    item =>
      item.progress?.status === "WAREHOUSE_ARRIVED" &&
      validTime(item.progress.warehouseArrivedAt) &&
      validTime(item.progress.warehouseScannedAt) &&
      !!item.packageId
  )
    ? null
    : "送倉須逐項到倉並具實際掃碼與原來源包裹證據；歷史未知請由倉庫核對。";
}
const progressResponseSchema = z
  .object({
    orderId: z.number().int().positive(),
    groupId: z.number().int().positive(),
    orderRevision: z.number().int().positive(),
    groupRevision: z.number().int().positive(),
    replayed: z.boolean(),
    items: z
      .array(
        z
          .object({
            itemId: z.number().int().positive(),
            progress: z
              .object({
                status: mallItemProgressSchema.nullable(),
                revision: z.number().int().positive().nullable(),
                orderedAt: z.string().nullable(),
                makingAt: z.string().nullable(),
                chinaInTransitAt: z.string().nullable(),
                warehouseArrivedAt: z.string().nullable(),
                directTwInTransitAt: z.string().nullable(),
                deliveredTwAt: z.string().nullable(),
                warehouseScannedAt: z.string().nullable(),
              })
              .strict(),
          })
          .strict()
      )
      .min(1),
  })
  .strict();
const progressReceiptSchema = z.discriminatedUnion("state", [
  z
    .object({ state: z.literal("UNCONFIRMED"), requestKey: z.string() })
    .strict(),
  z
    .object({
      state: z.literal("CONFIRMED"),
      requestKey: z.string(),
      result: progressResponseSchema,
    })
    .strict(),
]);
export function MallItemProgressActions({
  order,
  group,
  refresh,
}: {
  order: MallAdminOrderDTO;
  group: MallFulfillmentGroupDTO;
  refresh: () => Promise<void>;
}) {
  const zero = useMallZeroFulfillment(order, true);
  const utils = trpc.useUtils();
  const permissions = trpc.adminRoles.myPermissions.useQuery(undefined, {
    retry: false,
  });
  const [pending, setPending] = useState(false);
  const submit = async (
    input: import("@shared/mall").MallAdminInputs["updateItemProgress"]
  ): Promise<MallItemProgressResultDTO> => {
    setPending(true);
    try {
      // Existing authenticated transport; malformed business output remains unknown.
      return progressResponseSchema.parse(
        await getUntypedClient(utils.client).mutation(
          "mallAdmin.updateItemProgress",
          mallAdminInputs.updateItemProgress.parse(input)
        )
      );
    } finally {
      setPending(false);
    }
  };
  const lookup = (
    input: import("@shared/mall").MallAdminInputs["updateItemProgress"]
  ): Promise<unknown> =>
    getUntypedClient(utils.client).query(
      "mallAdmin.itemProgressResult",
      mallAdminInputs.updateItemProgress.parse(input)
    );
  return (
    <ItemProgressActions
      order={order}
      group={group}
      zeroVerified={
        !zero.isError &&
        !zero.isFetching &&
        zero.data?.fulfillmentAllowed === true &&
        zero.data.orderId === order.id
      }
      grants={
        !permissions.isLoading && !permissions.error
          ? (permissions.data ?? [])
          : []
      }
      pending={pending}
      submit={submit}
      lookup={lookup}
      refresh={refresh}
    />
  );
}
export function ItemProgressActions({
  order,
  group,
  grants,
  zeroVerified = false,
  pending = false,
  submit,
  lookup,
  refresh,
}: {
  order: MallAdminOrderDTO;
  group: MallFulfillmentGroupDTO;
  grants: readonly string[];
  zeroVerified?: boolean;
  pending?: boolean;
  submit: (
    input: import("@shared/mall").MallAdminInputs["updateItemProgress"]
  ) => Promise<MallItemProgressResultDTO>;
  lookup?: (
    input: import("@shared/mall").MallAdminInputs["updateItemProgress"]
  ) => Promise<unknown>;
  refresh: () => Promise<void>;
}) {
  const [target, setTarget] = useState<MallItemProgressStatus>("MAKING");
  const [selected, setSelected] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const attempt = useRef<
    import("@shared/mall").MallAdminInputs["updateItemProgress"] | null
  >(null);
  const [unknown, setUnknown] = useState(false);
  const uncertain = useRef(false);
  const flight = useRef(false);
  const confirmed = useRef<string | null>(null);
  const alive = useRef(true);
  const scope = useRef(getWebSession()).current;
  const binding = `${order.id}:${group.id}`;
  const activeBinding = useRef(binding);
  activeBinding.current = binding;
  const current = () =>
    alive.current &&
    isCurrentWebSession(scope) &&
    activeBinding.current === binding;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const previewSignature = useRef<string | null>(null);
  const path: readonly MallItemProgressStatus[] =
    group.deliveryMode === "WAREHOUSE" ? warehousePath : directPath;
  const required =
    target === "MAKING"
      ? ["mall_orders"]
      : group.deliveryMode === "WAREHOUSE"
        ? ["mall_orders", "warehouse_scan"]
        : ["mall_orders", "shipments"];
  const authorized =
    grants.includes("super_admin") ||
    (required.every(grant => grants.includes(grant)) &&
      grants.includes(`warehouse_scope:${group.warehouseId}`));
  const allowed = group.items.filter(item => {
    const progress = item.progress;
    const current = progress?.status;
    return (
      progress &&
      current &&
      path.indexOf(current) >= 0 &&
      path.indexOf(target) === path.indexOf(current) + 1 &&
      !item.reservationReleasedAt &&
      progress.revision === item.revision &&
      typeof item.revision === "number" &&
      Number.isSafeInteger(item.revision) &&
      item.revision > 0 &&
      validTime(progress[progressTimeFields[current]])
    );
  });
  const selectedRows = allowed.filter(item => selected.includes(item.id));
  const dispatch =
    target === "CHINA_IN_TRANSIT" || target === "DIRECT_TW_IN_TRANSIT";
  const revisionsReady =
    typeof group.revision === "number" &&
    Number.isSafeInteger(group.revision) &&
    group.revision > 0 &&
    Number.isSafeInteger(order.revision) &&
    order.revision > 0;
  const baseReady =
    order.paymentStatus === "APPROVED" &&
    (zeroVerified ||
      order.payments.some(
        payment =>
          payment.purpose === "BASE" &&
          payment.status === "APPROVED" &&
          payment.orderId === order.id &&
          payment.amount === order.amount &&
          !!payment.proofUrl &&
          validTime(payment.submittedAt) &&
          validTime(payment.reviewedAt)
      ));
  const block = !authorized
    ? "須有對應職務及指定倉範圍權限；未授權不可登記。"
    : !revisionsReady
      ? "尚未取得訂單／批次 revision，請重新載入。"
      : order.status !== "OPEN" ||
          ["COMPLETED", "CANCELLED"].includes(group.status)
        ? "此訂單或配送批次不可變更貨態。"
        : !baseReady
          ? "製作及派送須有完整 BASE 原核款，或已驗證的零應付原扣抵與零票財務分流。"
          : target !== "MAKING"
            ? dispatch
              ? fulfillBlock(order, group)
              : postDispatchPaymentBlock(order, group)
            : null;
  const busy = pending || sending;
  const ready =
    !block &&
    selectedRows.length > 0 &&
    selectedRows.length === selected.length &&
    !!reason.trim() &&
    (target === "MAKING" || !!reference.trim()) &&
    !(
      dispatch &&
      group.deliveryMode === "WAREHOUSE" &&
      selected.length !== 1
    ) &&
    !(dispatch && reference.trim().length > 128);
  const signature = JSON.stringify([
    order.revision,
    group.revision,
    selectedRows.map(item => [item.id, item.revision]),
    target,
    reason,
    reference,
  ]);
  const revisionIdentity = `${order.id}:${order.revision}:${group.id}:${group.revision}`;
  const locked =
    busy || unknown || confirmed.current === revisionIdentity || !current();
  const change = () => {
    if (
      !current() ||
      flight.current ||
      uncertain.current ||
      confirmed.current === revisionIdentity
    )
      return false;
    setConfirmOpen(false);
    setError("");
    setMessage("");
    attempt.current = null;
    return true;
  };
  const execute = async () => {
    if (
      !confirmOpen ||
      !ready ||
      busy ||
      flight.current ||
      uncertain.current ||
      confirmed.current === revisionIdentity ||
      !current()
    )
      return;
    flight.current = true;
    let dispatched = false;
    let responseReceived = false;
    setSending(true);
    setError("");
    setMessage("");
    try {
      if (previewSignature.current !== signature) {
        setConfirmOpen(false);
        setError("預覽後資料已更新，請重新核對本批。");
        return;
      }
      if (!attempt.current) {
        if (!crypto?.randomUUID)
          throw new Error("無法建立安全請求識別，請更新瀏覽器。");
        attempt.current = mallAdminInputs.updateItemProgress.parse({
          orderId: order.id,
          groupId: group.id,
          requestKey: crypto.randomUUID(),
          expectedOrderRevision: order.revision,
          expectedGroupRevision: group.revision,
          items: selectedRows
            .map(item => ({ itemId: item.id, expectedRevision: item.revision }))
            .sort((a, b) => a.itemId - b.itemId),
          target,
          reason: reason.trim(),
          ...(target !== "MAKING"
            ? { evidence: { reference: reference.trim() } }
            : {}),
        });
      }
      dispatched = true;
      const response = await submit(attempt.current);
      responseReceived = true;
      if (!current()) return;
      const result = progressResponseSchema.parse(response);
      if (
        result.orderId !== order.id ||
        result.groupId !== group.id ||
        result.items.length !== selectedRows.length ||
        result.items.some(
          item =>
            !selected.includes(item.itemId) ||
            item.progress.status !== target ||
            !validTime(item.progress[progressTimeFields[target]])
        )
      )
        throw new Error("伺服器未回傳完整相鄰貨態結果，請重新載入核對。");
      confirmed.current = revisionIdentity;
      setConfirmOpen(false);
      setSelected([]);
      setReason("");
      setReference("");
      attempt.current = null;
      setMessage(
        result.replayed
          ? "已取得原請求結果；請核對更新後逐品項紀錄。"
          : "登記已完成，請核對更新後逐品項時間軸。"
      );
      try {
        await refresh();
      } catch {
        if (current())
          setMessage("登記已完成，紀錄暫時無法更新，請重新載入核對。");
      }
    } catch (cause) {
      if (!current()) return;
      // Only an explicit structured server rejection proves this transaction did not commit.
      // Message text, transport errors and malformed business output never authorize replay.
      const code = (cause as { data?: { code?: string } } | null)?.data?.code;
      const rejected =
        dispatched &&
        !responseReceived &&
        [
          "BAD_REQUEST",
          "UNAUTHORIZED",
          "FORBIDDEN",
          "NOT_FOUND",
          "CONFLICT",
          "PRECONDITION_FAILED",
        ].includes(code ?? "");
      if (dispatched && !rejected) {
        uncertain.current = true;
        setUnknown(true);
        setError(
          "尚未確認本批登記結果，請先重新載入原批次紀錄或聯絡客服核對，勿重複送出。"
        );
      } else
        setError(
          rejected
            ? "本批登記未獲接受，請核對資料後再試。"
            : "本批尚未送出，請重新核對資料後再試。"
        );
      try {
        await refresh();
      } catch {
        /* Preserve the original key/revisions; a read failure never permits replay. */
      }
    } finally {
      flight.current = false;
      if (current()) setSending(false);
    }
  };
  const confirmOriginal = async () => {
    const original = attempt.current;
    if (
      !current() ||
      flight.current ||
      !uncertain.current ||
      !original ||
      original.orderId !== order.id ||
      original.groupId !== group.id
    )
      return;
    flight.current = true;
    setSending(true);
    const matching = () =>
      current() && attempt.current === original && uncertain.current;
    try {
      if (!lookup) {
        // Source-only consumers may refresh, but a list/status read is never receipt evidence.
        await refresh();
        return;
      }
      const receipt = progressReceiptSchema.parse(await lookup(original));
      if (!matching()) return;
      if (
        receipt.state !== "CONFIRMED" ||
        receipt.requestKey !== original.requestKey
      ) {
        setError("尚未確認本批登記結果，結果仍待確認，勿重複送出。");
        return;
      }
      const result = receipt.result;
      const items = [...original.items].sort((a, b) => a.itemId - b.itemId);
      if (
        result.replayed !== true ||
        result.orderId !== original.orderId ||
        result.groupId !== original.groupId ||
        result.orderRevision !== original.expectedOrderRevision + 1 ||
        result.groupRevision !== original.expectedGroupRevision + 1 ||
        result.items.length !== items.length ||
        result.items.some(
          (item, index) =>
            item.itemId !== items[index].itemId ||
            item.progress.revision !== items[index].expectedRevision + 1 ||
            item.progress.status !== original.target ||
            !validTime(item.progress[progressTimeFields[original.target]])
        )
      )
        throw new Error("INVALID_ORIGINAL_RESULT");
      // Only this exact live attempt may be cleared, never a later operation or another account.
      if (!matching()) return;
      confirmed.current = `${original.orderId}:${original.expectedOrderRevision}:${original.groupId}:${original.expectedGroupRevision}`;
      attempt.current = null;
      uncertain.current = false;
      setUnknown(false);
      setConfirmOpen(false);
      setSelected([]);
      setReason("");
      setReference("");
      setError("");
      setMessage("已取得原請求結果；請核對更新後逐品項紀錄。");
      try {
        await refresh();
      } catch {
        if (current())
          setMessage("已取得原請求結果，紀錄暫時無法更新，請重新載入核對。");
      }
    } catch {
      if (matching())
        setError("原請求結果暫時無法確認，結果仍待確認，勿重複送出。");
    } finally {
      flight.current = false;
      if (current()) setSending(false);
    }
  };
  useOrderWorkSafety(
    selected.length > 0 || !!reason.trim() || !!reference.trim() || confirmOpen,
    busy || unknown
  );
  if (!group.items.some(item => item.progress?.status))
    return (
      <p className="text-sm text-muted-foreground">
        <UiText
          id="copy.2f4b12a60a5393b0fc62"
          fallback={
            "歷史品項缺新貨態證據，不開放任意遷移；沿用既有追蹤與來源核對。"
          }
        />
      </p>
    );
  return (
    <section
      className="space-y-3 rounded-xl border border-primary/20 p-4"
      aria-label="逐品項分批貨態登記"
    >
      <h4 className="font-semibold">
        <UiText
          id="copy.4b3940907b84f3872412"
          fallback={"逐品項相鄰貨態／分批登記"}
        />
      </h4>
      <p className="text-sm text-muted-foreground">
        只操作選取的完整品項，不拆同一品項數量；伺服器再驗權限、付款、revision、證據、來源同倉。服務不支援或資料衝突時會拒絕，不會略過貨態。
      </p>
      <label className="block text-sm">
        下一步
        <select
          className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          value={target}
          disabled={locked}
          onChange={event => {
            const parsed = mallItemProgressSchema.safeParse(event.target.value);
            if (
              parsed.success &&
              path.includes(parsed.data) &&
              parsed.data !== "ORDERED" &&
              change()
            ) {
              setTarget(parsed.data);
              setSelected([]);
            }
          }}
        >
          {path
            .filter(status => status !== "ORDERED")
            .map(status => (
              <option value={status} key={status}>
                {progressLabels[status]}
              </option>
            ))}
        </select>
      </label>
      {block && <p className="text-sm text-muted-foreground">{block}</p>}
      <fieldset disabled={locked || !!block} className="space-y-2">
        <legend className="text-sm font-semibold">符合相鄰步驟的品項</legend>
        {allowed.length ? (
          allowed.map(item => (
            <Check
              key={item.id}
              label={`${item.snapshot.productName} · ${item.snapshot.skuCode} · ${item.quantity} 件`}
              checked={selected.includes(item.id)}
              onChange={checked => {
                if (change())
                  setSelected(current =>
                    checked
                      ? [...current.filter(id => id !== item.id), item.id]
                      : current.filter(id => id !== item.id)
                  );
              }}
            />
          ))
        ) : (
          <p className="text-sm">
            <UiText
              id="copy.c9f180bd50a097059b6a"
              fallback={"沒有可採用此步驟的品項；不略過中間貨態。"}
            />
          </p>
        )}
        <Field
          label="登記原因"
          value={reason}
          onChange={value => {
            if (change()) setReason(value);
          }}
          required
          multiline
        />
        {target !== "MAKING" && (
          <Field
            label={
              dispatch ? "本批物流單號（最多 128 字）" : "到倉／送達證據參考"
            }
            value={reference}
            onChange={value => {
              if (change()) setReference(value);
            }}
            required
          />
        )}
      </fieldset>
      {dispatch && group.deliveryMode === "WAREHOUSE" && (
        <p className="text-sm">
          <UiText
            id="copy.bdbcf16a6b7499437428"
            fallback={
              "送倉派送須一次選一品項、填該品項物流單號，建立同倉會員來源預報。"
            }
          />
        </p>
      )}
      <AdminActionBar>
        <Button
          className={actionClass}
          disabled={!ready || locked}
          onClick={() => {
            if (
              ready &&
              !locked &&
              !uncertain.current &&
              !flight.current &&
              current()
            ) {
              previewSignature.current = signature;
              setConfirmOpen(true);
            }
          }}
        >
          預覽本批貨態登記
        </Button>
      </AdminActionBar>
      {confirmOpen && (
        <div
          role="group"
          aria-label="二次確認品項貨態"
          className="space-y-3 rounded-xl bg-primary/5 p-3"
        >
          <p className="text-sm">
            本批 {selectedRows.length} 個品項 → {progressLabels[target]}
            <UiText
              id="copy.a8f42f745381975cfb8d"
              fallback={"。任何品項版本／證據不符全批拒絕，不作部分成功。"}
            />
          </p>
          <p className="whitespace-pre-wrap text-sm">原因：{reason}</p>
          {reference && <p className="break-all text-sm">證據：{reference}</p>}
          <AdminActionBar>
            <Button
              className={actionClass}
              disabled={!ready || locked}
              onClick={() => void execute()}
            >
              {busy ? "處理中…" : "確認登記本批"}
            </Button>
            <Button
              variant="outline"
              className={actionClass}
              disabled={busy}
              onClick={() => setConfirmOpen(false)}
            >
              返回核對
            </Button>
          </AdminActionBar>
        </div>
      )}
      {unknown && (
        <div>
          <p className="text-sm">
            僅查核原請求結果；未確認前保持鎖定，不重送登記。
          </p>
          <Button
            variant="outline"
            className={actionClass}
            disabled={busy || !current()}
            onClick={() => void confirmOriginal()}
          >
            重新載入本批貨態紀錄
          </Button>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 font-bold text-red-900"
        >
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}

function postDispatchPaymentBlock(
  order: MallAdminOrderDTO,
  group: MallFulfillmentGroupDTO
): string | null {
  if (group.deliveryMode === "WAREHOUSE") return null;
  const quote = group.quotes.find(
    row =>
      row.revision === group.quoteRevision &&
      row.status === "ACCEPTED" &&
      validTime(row.acceptedAt)
  );
  if (!quote) return "直送須先取得本版附加費報價與客戶明確同意。";
  try {
    if (twdToCents(quote.amount) === 0) return null;
    const extra = order.payments.find(
      payment =>
        payment.purpose === "EXTRA" &&
        payment.groupId === group.id &&
        payment.quoteId === quote.id &&
        payment.status === "APPROVED" &&
        twdToCents(payment.amount) === twdToCents(quote.amount) &&
        !!payment.proofUrl &&
        validTime(payment.submittedAt) &&
        validTime(payment.reviewedAt)
    );
    return group.extraChargeStatus === "PAID" && extra
      ? null
      : "直送附加費尚未具完整人工核款證據。";
  } catch {
    return "附加費資料格式無法驗證，請重新載入。";
  }
}
