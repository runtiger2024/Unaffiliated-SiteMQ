import { UiText } from "@/components/UiText";
import { useRef, useState, type ReactNode } from "react";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminWorkSections,
} from "@/components/admin/AdminWorkspaces";
import {
  OrderWorkSafetyContext,
  useOrderWorkSafety,
  useOrderWorkSafetyRegistry,
} from "@/components/admin/workspace-12-order-safety";
import { WMInvoiceReview } from "./WMInvoiceReview";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import type { MallAdminOrderDTO } from "@shared/mall";
import { Textarea } from "@/components/ui/textarea";
import { PaymentReview } from "./PaymentReview";
import { MallCampaignEvidence } from "./MallCampaignEvidence";
import { MallOriginalRefundStatus } from "./MallOriginalRefundStatus";
import { MallReturnWorkflow } from "./MallReturnWorkflow";
import { PurchaseDetail } from "../../mall/PurchaseDetail";
import {
  ZeroFulfillmentNotice,
  useMallZeroFulfillment,
  zeroPaymentCandidate,
} from "../../mall/ZeroFulfillment";
import { FulfillmentGroup } from "./FulfillmentGroup";
import {
  orderLabels,
  paymentLabels,
  invoiceBlock,
  money,
  dateTime,
} from "./helpers";
import { Loading, Failure, Info, actionClass } from "./ui";
import { mallDetailReadAccess } from "./detailReadAccess";

export function OrderDetail({
  id,
  back,
  deliveryDetails,
}: {
  id: number;
  back: () => void;
  deliveryDetails?: ReactNode;
}) {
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
      {!query.data && (
        <Button variant="outline" className={actionClass} onClick={back}>
          返回訂單列表
        </Button>
      )}
      {query.data ? (
        <>
          <OrderDetailView
            key={id}
            order={query.data}
            refresh={refresh}
            reading={query.isFetching || !!query.error}
            back={back}
            deliveryDetails={deliveryDetails}
          />
          {query.error && (
            <Failure
              message="資料暫時無法更新，請只重新讀取；原工作內容仍保留。"
              retry={() => void query.refetch()}
            />
          )}
        </>
      ) : query.isLoading ? (
        <Loading label="載入訂單詳情" />
      ) : query.error ? (
        <Failure
          message="資料暫時無法取得，請只重新讀取。"
          retry={() => void query.refetch()}
        />
      ) : null}
    </div>
  );
}
export function OrderDetailView({
  order,
  refresh,
  reading = false,
  back,
  deliveryDetails,
}: {
  order: MallAdminOrderDTO;
  refresh: () => Promise<void>;
  reading?: boolean;
  back?: () => void;
  deliveryDetails?: ReactNode;
}) {
  const safety = useOrderWorkSafetyRegistry();
  const zero = useMallZeroFulfillment(order, true);
  const scope = getWebSession();
  const invoiceLock = useRef(false);
  const [invoiceUnknown, setInvoiceUnknown] = useState(false);
  const [invoiceConfirm, setInvoiceConfirm] = useState(false);
  const [invoiceError, setInvoiceError] = useState("");
  const permissions = trpc.adminRoles.myPermissions.useQuery(undefined, {
    retry: false,
  });
  const actor = trpc.auth.me.useQuery(undefined, { retry: false });
  const detailAccess = mallDetailReadAccess(
    actor.data,
    permissions.data,
    scope.accountId,
    !actor.isLoading &&
      !actor.isFetching &&
      !actor.error &&
      !permissions.isLoading &&
      !permissions.isFetching &&
      !permissions.error
  );
  const returnAllowed =
    !reading &&
    !actor.isLoading &&
    !actor.isFetching &&
    !actor.error &&
    !permissions.isLoading &&
    !permissions.isFetching &&
    !permissions.error &&
    !!actor.data?.isActive &&
    actor.data.id === scope.accountId &&
    (actor.data.role === "admin" ||
      !!permissions.data?.some(
        grant => grant === "super_admin" || grant === "mall_orders"
      ));
  const financeAccess =
    !actor.isLoading &&
    !actor.isFetching &&
    !actor.error &&
    !!actor.data?.isActive &&
    actor.data.id === scope.accountId &&
    !permissions.error &&
    !permissions.isLoading &&
    !permissions.isFetching &&
    !!permissions.data?.some(
      grant => grant === "invoices" || grant === "super_admin"
    );
  const financeAllowed = !reading && financeAccess;
  const unresolved = ["ISSUING", "ERROR"].includes(order.invoiceStatus);
  const invoiceMutation = trpc.mallAdmin.issueInvoice.useMutation({
    onSuccess: async result => {
      invoiceLock.current = false;
      if (!isCurrentWebSession(scope)) return;
      if (result.status === "ISSUED" && result.invoiceNumber)
        toast.success(`發票已配號：${result.invoiceNumber}`);
      else
        toast.info(
          "已同步處理狀態；尚未確認配號時，不代表開票成功，也不可盲目重開。"
        );
      setInvoiceConfirm(false);
      setInvoiceError("");
      try {
        await refresh();
      } catch {
        if (isCurrentWebSession(scope))
          setInvoiceError("發票狀態已取得；訂單暫時無法更新，請只重新讀取。");
      }
    },
    onError: async () => {
      invoiceLock.current = false;
      if (!isCurrentWebSession(scope)) return;
      setInvoiceUnknown(true);
      setInvoiceConfirm(false);
      setInvoiceError(
        "尚未確認原發票結果，請只重讀原發票核對資料，勿重複申請。"
      );
    },
  });
  const invoiceReason = invoiceBlock(order);
  const canSync =
    !invoiceUnknown &&
    financeAllowed &&
    !order.invoiceNumber &&
    !["ISSUED", "VOIDED"].includes(order.invoiceStatus) &&
    (unresolved || !invoiceReason);
  return (
    <OrderWorkSafetyContext.Provider value={safety}>
      <AdminRecordShell
        title={order.orderNo}
        summary={
          <header className="space-y-3">
            <p className="break-words text-sm font-semibold">
              {order.items
                .map(
                  item =>
                    `${item.snapshot.productName} · ${item.snapshot.skuCode} × ${item.quantity}`
                )
                .join("；") || "未提供商品快照"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{orderLabels[order.status]}</Badge>
              <Badge
                variant={
                  order.paymentStatus === "REVIEWING"
                    ? "destructive"
                    : "secondary"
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
            {order.memberSnapshot && (
              <p className="text-sm">
                成立時購買會員：{order.memberSnapshot.name || "姓名未提供"} ·{" "}
                {order.memberSnapshot.memberNo ||
                  `會員識別 ${order.memberSnapshot.userId}`}
              </p>
            )}
          </header>
        }
        onBack={() => back?.()}
        dirty={safety.dirty || invoiceConfirm}
        blocked={safety.blocked || invoiceMutation.isPending || invoiceUnknown}
        backLabel="返回訂單列表"
      >
        <AdminWorkSections
          initial="payment"
          label="選擇此訂單工作"
          sections={[
            {
              id: "data",
              label: "訂單資料與購買明細",
              content: (
                <>
                  {" "}
                  <div className="grid gap-4 lg:grid-cols-2">
                    {detailAccess.member ? (
                      <MemberCard userId={order.userId} />
                    ) : (
                      <Info title="購買會員">
                        <p>
                          會員完整資料須獨立會員管理權限；本單收件資料依原訂單快照。
                        </p>
                      </Info>
                    )}
                    <Info title="此訂單收件人（與購買會員分開）">
                      {order.recipientSnapshot ? (
                        <>
                          <p>
                            {order.recipientSnapshot.name} ·{" "}
                            {order.recipientSnapshot.phone}
                          </p>
                          <p className="whitespace-pre-wrap">
                            {order.recipientSnapshot.address}
                          </p>
                        </>
                      ) : (
                        <>
                          <p>
                            <UiText
                              id="copy.732336a61fcacca73ad8"
                              fallback={"送倉配送，無台灣收件資料"}
                            />
                          </p>
                          <p>
                            指定倉：
                            {order.groups
                              .map(
                                group =>
                                  `${group.warehouseSnapshot.name} · ${group.warehouseSnapshot.code}`
                              )
                              .join("／") || "未提供倉庫快照"}
                          </p>
                        </>
                      )}
                    </Info>
                  </div>
                  {order.customerNote && (
                    <Info title="客戶訂單備註（成立時快照，不可編輯）">
                      <p className="whitespace-pre-wrap break-words">
                        {order.customerNote}
                      </p>
                    </Info>
                  )}
                  <PurchaseDetail orderId={order.id} management />
                  {order.items.some(i => !!i.snapshot.campaign) && (
                    <MallCampaignEvidence order={order} refresh={refresh} />
                  )}
                </>
              ),
            },
            {
              id: "payment",
              label: "核款",
              content: (
                <>
                  {" "}
                  <section className="space-y-4">
                    <h3 className="text-lg font-semibold">
                      全額款項與附加費補款
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      <UiText
                        id="copy.06971943c7d20f3d06d3"
                        fallback={
                          "BASE 全額核准與所有附加費確定、補款核准後，伺服器自動保留完整訂單開票意圖。外部未確認不撤銷已核款結果；請核對下方發票與操作紀錄。"
                        }
                      />
                    </p>
                    <div className="grid items-start gap-4 lg:grid-cols-2">
                      {order.payments.map(payment => (
                        <PaymentReview
                          key={payment.id}
                          payment={payment}
                          refresh={refresh}
                          campaign={order.items.some(
                            i => !!i.snapshot.campaign
                          )}
                        />
                      ))}
                    </div>
                  </section>
                  {zeroPaymentCandidate(order) && (
                    <ZeroFulfillmentNotice
                      state={zero.data}
                      loading={zero.isLoading || zero.isFetching}
                      error={zero.isError}
                    />
                  )}
                </>
              ),
            },
            {
              id: "delivery",
              label: "配送",
              content: (
                <>
                  {" "}
                  <section className="space-y-4">
                    <h3 className="text-lg font-semibold">
                      配送分組與逐品項進度
                    </h3>
                    {order.groups.map(group => (
                      <FulfillmentGroup
                        key={group.id}
                        order={order}
                        group={group}
                        refresh={refresh}
                      />
                    ))}
                  </section>
                  {deliveryDetails}
                </>
              ),
            },
            {
              id: "returns",
              label: "退貨",
              content: (
                <>
                  {" "}
                  <MallReturnWorkflow
                    order={order}
                    refresh={refresh}
                    reviewAllowed={returnAllowed}
                  />
                </>
              ),
            },
            {
              id: "refund",
              label: "退款",
              content: (
                <>
                  {" "}
                  {detailAccess.refund ? (
                    order.payments
                      .filter(
                        p =>
                          p.purpose === "BASE" &&
                          ["APPROVED", "REFUNDED"].includes(p.status)
                      )
                      .map(p => (
                        <MallOriginalRefundStatus
                          key={`refund-${order.id}-${p.id}`}
                          orderId={order.id}
                          paymentId={p.id}
                          returns={order.returns}
                          refresh={refresh}
                        />
                      ))
                  ) : (
                    <p className="text-sm">
                      <UiText
                        id="copy.8a50ed4cdef095da201d"
                        fallback={
                          "原退款查核須目前有效的完整財務管理員；倉庫履約不代查或派送退款。"
                        }
                      />
                    </p>
                  )}
                </>
              ),
            },
            {
              id: "invoice",
              label: "發票",
              content: (
                <>
                  {" "}
                  <Card className="rounded-2xl">
                    <CardHeader>
                      <CardTitle className="text-lg">商城自動發票</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <dl className="grid gap-3 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-muted-foreground">種類／狀態</dt>
                          <dd>
                            {order.invoiceSnapshot.type === "COMPANY"
                              ? "企業發票"
                              : "個人發票"}{" "}
                            ·{" "}
                            {order.invoiceStatus === "ERROR"
                              ? "結果未確認／需財務處理"
                              : order.invoiceStatus === "ISSUING"
                                ? "意圖已保留，處理中"
                                : order.invoiceStatus === "ISSUED"
                                  ? "已配號"
                                  : order.invoiceStatus === "VOIDED"
                                    ? "已作廢"
                                    : "尚未保留開票"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">發票號碼</dt>
                          <dd>{order.invoiceNumber || "尚未確認配號"}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            買方姓名／企業抬頭
                          </dt>
                          <dd>
                            {order.invoiceSnapshot.type === "COMPANY"
                              ? order.invoiceSnapshot.invoiceTitle ||
                                "缺少企業抬頭"
                              : order.invoiceSnapshot.buyerName ||
                                "歷史未提供買方姓名"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">統編</dt>
                          <dd>{order.invoiceSnapshot.taxId || "不適用"}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            發票電子郵件
                          </dt>
                          <dd className="break-all">
                            {order.invoiceSnapshot.email || "未提供"}
                          </dd>
                        </div>
                      </dl>
                      <p className="text-sm leading-6 text-muted-foreground">
                        <UiText
                          id="copy.3f3ba93cc287a0d8b1a7"
                          fallback={
                            "新商城發票仍使用「商品一批」；原規格見購買明細附件，歷史已開發票不改寫。企業抬頭是買方，不是商品品名。未知／查無／超期只查原商家、原 key；已配號永不再次開立。小數金額不湊整數，交財務處理。"
                          }
                        />
                      </p>
                      {!financeAllowed && (
                        <p className="text-sm">
                          發票同步及財務操作須獨立發票權限；核款職務不因此取得任意開票權限。
                        </p>
                      )}
                      {financeAllowed && (
                        <AdminActionBar>
                          <Button
                            className={actionClass}
                            disabled={!canSync || invoiceMutation.isPending}
                            onClick={() => {
                              if (canSync) setInvoiceConfirm(true);
                            }}
                          >
                            {unresolved
                              ? "同步原發票處理狀態"
                              : "財務檢查並準備商城發票"}
                          </Button>
                        </AdminActionBar>
                      )}
                      {invoiceReason && !unresolved && (
                        <p className="text-sm text-muted-foreground">
                          {invoiceReason}
                        </p>
                      )}
                      {invoiceError && (
                        <p
                          role="alert"
                          className="rounded-xl border border-red-200 bg-red-50 p-3 font-bold text-red-900"
                        >
                          {invoiceError}
                        </p>
                      )}
                      {invoiceConfirm && canSync && (
                        <div
                          role="group"
                          aria-label="確認發票同步"
                          className="space-y-3 rounded-xl border p-4"
                        >
                          <p className="text-sm">
                            {unresolved
                              ? "交由後端同步同一不可變意圖；已嘗試送出或未知結果僅查原單，不重送。若仍為首次 PREPARED，後端只允許該意圖的一次初送。"
                              : "僅財務補辦；後端仍驗完整核款、費用與原意圖，不會建立第二張發票。"}
                          </p>
                          <div className="flex gap-3">
                            <Button
                              className={actionClass}
                              disabled={invoiceMutation.isPending}
                              onClick={() => {
                                if (
                                  invoiceLock.current ||
                                  invoiceUnknown ||
                                  !isCurrentWebSession(scope)
                                )
                                  return;
                                invoiceLock.current = true;
                                invoiceMutation.mutate({ orderId: order.id });
                              }}
                            >
                              確認同步原意圖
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
                      {financeAccess && (
                        <MallInvoiceFinance
                          order={order}
                          refresh={refresh}
                          reading={reading}
                        />
                      )}
                    </CardContent>
                  </Card>
                </>
              ),
            },
            {
              id: "history",
              label: "操作紀錄",
              content: (
                <>
                  {" "}
                  <section className="rounded-2xl border bg-card text-card-foreground">
                    <h3 className="px-5 py-4 font-semibold">
                      訂單操作紀錄（{order.events.length}）
                    </h3>
                    <ol className="space-y-4 px-5 pb-5">
                      {order.events.map(event => (
                        <li
                          key={event.id}
                          className="border-l-2 border-primary/20 pl-4"
                        >
                          <p className="whitespace-pre-wrap break-words text-sm leading-6">
                            {event.message}
                          </p>
                          <time className="text-sm text-muted-foreground">
                            {dateTime(event.createdAt)}
                          </time>
                        </li>
                      ))}
                    </ol>
                  </section>
                </>
              ),
            },
          ]}
        />
      </AdminRecordShell>
    </OrderWorkSafetyContext.Provider>
  );
}
export function MallInvoiceFinance({
  order,
  refresh,
  reading = false,
}: {
  order: MallAdminOrderDTO;
  refresh: () => Promise<void>;
  reading?: boolean;
}) {
  const query = trpc.admin.invoices.mallState.useQuery({ orderId: order.id });
  const [voidOpen, setVoidOpen] = useState(false);
  const scope = getWebSession();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [voidUnknown, setVoidUnknown] = useState(false);
  const voidLock = useRef(false);
  const mutation = trpc.admin.invoices.void.useMutation({
    onSuccess: async result => {
      voidLock.current = false;
      if (!isCurrentWebSession(scope)) return;
      result.success
        ? toast.success("發票已確認作廢")
        : toast.info("作廢未確認；保留原狀態，只查詢原申請。");
      if (!result.success) setVoidUnknown(true);
      setVoidOpen(false);
      try {
        const values = await Promise.all([refresh(), query.refetch()]);
        if (values[1].error) throw values[1].error;
      } catch {
        if (isCurrentWebSession(scope))
          setError("已取得處理回覆；發票資料暫時無法更新，請只重讀。");
      }
    },
    onError: async () => {
      voidLock.current = false;
      if (isCurrentWebSession(scope)) {
        setVoidUnknown(true);
        setVoidOpen(false);
        setError("尚未確認作廢結果，請只查看原發票狀態，勿重複申請。");
      }
    },
  });
  useOrderWorkSafety(voidOpen, mutation.isPending || voidUnknown);
  const data = query.data;
  const submit = () => {
    if (
      reading ||
      !isCurrentWebSession(scope) ||
      voidLock.current ||
      voidUnknown
    )
      return;
    if (!voidOpen || mutation.isPending || !data?.invoiceId || !reason.trim()) {
      setError("請填寫財務原因並重新載入發票。");
      return;
    }
    if (data.revision !== order.revision) {
      setError("訂單已更新，請重新載入後再處理。");
      void refresh();
      return;
    }
    voidLock.current = true;
    mutation.mutate({
      id: data.invoiceId,
      orderId: order.id,
      expectedRevision: data.revision,
      reason: reason.trim(),
    });
  };
  return (
    <section
      className="space-y-3 rounded-xl border p-4"
      aria-label="商城發票受控財務處理"
    >
      <h4 className="font-semibold">財務狀態</h4>
      {query.isLoading ? (
        <p role="status">載入財務狀態…</p>
      ) : query.error ? (
        <Failure
          message="資料暫時無法取得，請只重新讀取。"
          retry={() => void query.refetch()}
        />
      ) : (
        data && (
          <>
            <p className="text-sm">
              原意圖：{data.intentState || "歷史無意圖／尚未準備"}
              {data.intentRevision ? ` · 版本 ${data.intentRevision}` : ""}
            </p>
            {data.lastError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 font-bold text-red-900"
              >
                {data.lastError}
              </p>
            )}
            {["UNKNOWN", "SENDING"].includes(data.intentState ?? "") && (
              <p>
                <UiText
                  id="copy.6e4263d929342bb9ba96"
                  fallback={"結果不明，只同步原單；查無或超期不代表未開票。"}
                />
              </p>
            )}
            {["NOT_SENT", "REJECTED"].includes(data.intentState ?? "") && (
              <p>
                <UiText
                  id="copy.31dde414033655701b25"
                  fallback={
                    "有未送出／可靠拒絕紀錄。須由財務使用原 key 與意圖版本的受控流程，不以此頁的狀態同步重送。"
                  }
                />
              </p>
            )}
            {data.intentState === "FINANCE_REQUIRED" && (
              <p>
                <UiText
                  id="copy.880ac698c8162a0b126d"
                  fallback={"需財務處理；不修改應收款湊整數、不盲目開票。"}
                />
              </p>
            )}
            <p className="text-sm">
              已確認折讓：{money(data.confirmedAllowanceAmount)}
              <UiText
                id="copy.f995682a97f86d011e10"
                fallback={
                  "。本頁不提供退款；逐項折讓需完整原品項來源及商城專用接口，不能自由填品名。"
                }
              />
            </p>
            {data.voidState && <p>作廢處理狀態：{data.voidState}</p>}
            {data.invoiceId &&
              data.invoiceStatus === "ISSUED" &&
              !voidUnknown && (
                <Button
                  className={actionClass}
                  variant="outline"
                  disabled={mutation.isPending || reading}
                  onClick={() => setVoidOpen(true)}
                >
                  {["PENDING", "UNKNOWN"].includes(data.voidState ?? "")
                    ? "查詢原作廢結果"
                    : "財務申請整張作廢"}
                </Button>
              )}
            {voidOpen && (
              <div className="space-y-3">
                <label className="block text-sm">
                  作廢原因
                  <Textarea
                    value={reason}
                    onChange={event => setReason(event.target.value)}
                    disabled={mutation.isPending || reading}
                    maxLength={1000}
                  />
                </label>
                <p className="text-sm">
                  <UiText
                    id="copy.11ad5c34d0c56ea75283"
                    fallback={
                      "二次確認原發票及原因；結果不明保留原申請，不重開、不退款。"
                    }
                  />
                </p>
                <div className="flex gap-3">
                  <Button
                    className={actionClass}
                    disabled={mutation.isPending || reading || !reason.trim()}
                    onClick={submit}
                  >
                    確認財務處理
                  </Button>
                  <Button
                    className={actionClass}
                    variant="outline"
                    disabled={mutation.isPending || reading}
                    onClick={() => setVoidOpen(false)}
                  >
                    返回核對
                  </Button>
                </div>
              </div>
            )}
          </>
        )
      )}
      {data?.invoiceId && (
        <WMInvoiceReview
          key={data.invoiceId}
          invoiceId={data.invoiceId}
          orderId={order.id}
          reading={reading}
          onUpdated={async () => {
            await Promise.all([refresh(), query.refetch()]);
          }}
        />
      )}
      {voidUnknown && (
        <Button
          variant="outline"
          onClick={() => {
            if (isCurrentWebSession(scope)) void query.refetch();
          }}
        >
          查看原作廢狀態
        </Button>
      )}
      {error && (
        <p role="alert" className="font-bold text-red-900">
          {error}
        </p>
      )}
    </section>
  );
}
function MemberCard({ userId }: { userId: number | null }) {
  const query = trpc.admin.users.getById.useQuery(
    { id: userId ?? 1 },
    { enabled: userId !== null, retry: false }
  );
  return (
    <Info title="購買會員（目前帳戶資料）">
      {userId === null ? (
        <p>
          <UiText
            id="copy.e8889f265e5db2abff33"
            fallback={"帳戶已移除；訂單與財務紀錄依規定保留。"}
          />
        </p>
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
        <p>
          <UiText
            id="copy.78093fe6cfc0a11792bb"
            fallback={"找不到會員資料 · 會員識別 "}
          />
          {userId}
        </p>
      )}
    </Info>
  );
}
