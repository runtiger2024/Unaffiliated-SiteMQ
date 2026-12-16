import { UiText } from "@/components/UiText";
import { useMemo, useState, useSyncExternalStore } from "react";
import { getWebSession, subscribeWebSession } from "@/lib/v402W0/session";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ClipboardList } from "lucide-react";
import {
  orderStatuses,
  paymentStatuses,
  type MallAdminOrderDTO,
  type MallFulfillmentGroupDTO,
  type MallOrderStatus,
  type MallPaymentStatus,
} from "@shared/mall";
import { OrderDetail } from "./v394/OrderDetail";
import { paymentLabels, orderLabels, money, dateTime } from "./v394/helpers";
import { Field, Choice, Loading, Failure, Pager, actionClass } from "./v394/ui";

const procurementOrderStatuses = orderStatuses;
const procurementPaymentStatuses = paymentStatuses;

export default function AdminMallOrders() {
  const session = useSyncExternalStore(
    subscribeWebSession,
    getWebSession,
    getWebSession
  );
  return (
    <AdminDashboardLayout>
      <AdminMallOrdersContent key={session.epoch} />
    </AdminDashboardLayout>
  );
}
export function AdminMallOrdersContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [status, setStatus] = useState<MallOrderStatus | undefined>();
  const [paymentStatus, setPaymentStatus] = useState<
    MallPaymentStatus | undefined
  >();
  const [detailId, setDetailId] = useState<number | null>(null);
  const [sort, setSort] = useState<"created_desc" | "waiting_oldest">(
    "created_desc"
  );
  const input = useMemo(
    () => ({
      page,
      limit: 20,
      search: submitted || undefined,
      status,
      paymentStatus,
      sort,
    }),
    [page, submitted, status, paymentStatus, sort]
  );
  const query = trpc.mallAdmin.orders.useQuery(input, {
    enabled: detailId === null,
  });
  const count = trpc.mallAdmin.pendingPaymentCount.useQuery(undefined, {
    refetchOnWindowFocus: true,
  });
  const detailTracking = trpc.mallAdmin.order.useQuery(
    { id: detailId ?? 1 },
    { enabled: detailId !== null }
  );
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <a
        href="/admin/reconciliation"
        className="inline-flex items-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
      >
        唯讀對帳（集中入口）
      </a>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <ClipboardList className="h-6 w-6 text-primary" />
            商城訂單管理
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            <UiText
              id="copy.0d10e8c3186ca7c159e7"
              fallback={"核對銀行轉帳、客服附加費、採購訂單與分批配送進度。"}
            />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            className={actionClass}
            disabled={detailId !== null}
            onClick={() => {
              setPaymentStatus("REVIEWING");
              setStatus(undefined);
              setSort("waiting_oldest");
              setSearch("");
              setSubmitted("");
              setPage(1);
              setDetailId(null);
            }}
          >
            <span>待核款</span>
            {count.data && (
              <Badge
                variant="destructive"
                className="ml-2"
                aria-label={`${count.data.count} 筆待核款`}
              >
                {count.data.count}
              </Badge>
            )}
          </Button>
          {count.isLoading && (
            <span role="status" className="text-sm text-muted-foreground">
              計數載入中…
            </span>
          )}
          {count.error && (
            <Button
              variant="outline"
              className={actionClass}
              onClick={() => void count.refetch()}
            >
              重試待核款計數
            </Button>
          )}
        </div>
      </header>
      {detailId !== null ? (
        <>
          <OrderDetail
            key={detailId}
            id={detailId}
            deliveryDetails={
              detailTracking.data ? (
                <OrderItemTrackingDetails groups={detailTracking.data.groups} />
              ) : null
            }
            back={() => {
              setDetailId(null);
              void query.refetch();
            }}
          />
        </>
      ) : (
        <>
          <form
            className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_10rem_auto]"
            onSubmit={event => {
              event.preventDefault();
              setPage(1);
              setSubmitted(search.trim());
            }}
          >
            <Field label="搜尋訂單" value={search} onChange={setSearch} />
            <Choice
              label="訂單狀態"
              value={status ?? "all"}
              onChange={value => {
                setStatus(procurementOrderStatuses.find(s => s === value));
                setPage(1);
              }}
            >
              <option value="all">全部</option>
              {procurementOrderStatuses.map(s => (
                <option key={s} value={s}>
                  {orderLabels[s]}
                </option>
              ))}
            </Choice>
            <Choice
              label="基本款狀態／待核款"
              value={paymentStatus ?? "all"}
              onChange={value => {
                setPaymentStatus(
                  procurementPaymentStatuses.find(s => s === value)
                );
                setPage(1);
              }}
            >
              <option value="all">全部</option>
              {procurementPaymentStatuses.map(s => (
                <option key={s} value={s}>
                  {s === "REVIEWING" ? "待核款（含附加費）" : paymentLabels[s]}
                </option>
              ))}
            </Choice>
            <Choice
              label="排序"
              value={sort}
              onChange={value => {
                setSort(
                  value === "waiting_oldest" ? "waiting_oldest" : "created_desc"
                );
                setPage(1);
              }}
            >
              <option value="created_desc">原建立順序（新到舊）</option>
              <option value="waiting_oldest">
                <UiText
                  id="copy.e03b5b3718886463b9d4"
                  fallback={"等待最久優先（未知時間最後）"}
                />
              </option>
            </Choice>
            <Button variant="outline" className={actionClass} type="submit">
              搜尋
            </Button>
          </form>
          {paymentStatus === "REVIEWING" && (
            <p className="text-sm leading-6 text-muted-foreground">
              <UiText
                id="copy.663b085745407d868bda"
                fallback={
                  "顯示任何款項待核准的訂單，包含配送附加費；每張訂單只列一次。紅色數字為待核款筆數。"
                }
              />
            </p>
          )}
          {query.isLoading ? (
            <Loading />
          ) : query.error ? (
            <Failure
              message="訂單資料暫時無法取得，請重新讀取。"
              retry={() => void query.refetch()}
            />
          ) : !query.data?.items.length ? (
            <Card>
              <CardContent className="p-6 text-muted-foreground">
                沒有符合條件的訂單。
              </CardContent>
            </Card>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                共 {query.data.total} 筆訂單
              </p>
              <div className="grid gap-4 lg:grid-cols-2">
                {query.data.items.map((order: MallAdminOrderDTO) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    open={() => setDetailId(order.id)}
                  />
                ))}
              </div>
              <Pager
                page={page}
                hasMore={query.data.hasMore}
                busy={query.isFetching}
                onPage={setPage}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
export function OrderItemTrackingDetails({
  groups,
}: {
  groups: MallFulfillmentGroupDTO[];
}) {
  return (
    <section className="space-y-4" aria-label="逐件物流細節">
      <h3 className="text-lg font-semibold">逐件物流細節</h3>
      {groups.map(group => (
        <Card key={group.id} className="min-w-0 rounded-2xl">
          <CardHeader>
            <CardTitle className="text-lg">配送組 {group.id}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {group.items.map(item => (
              <div
                key={item.id}
                className="space-y-1 rounded-xl border p-3 text-sm"
              >
                <p className="break-words font-semibold">
                  {item.snapshot.productName} · {item.snapshot.skuCode} ·{" "}
                  {item.quantity} 件
                </p>
                <p className="break-words">
                  物流商：{item.carrier || "未提供"}
                </p>
                <p className="break-all select-text">
                  物流單號：{item.trackingNumber || "未提供"}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
export function OrderCard({
  order,
  open,
}: {
  order: MallAdminOrderDTO;
  open: () => void;
}) {
  const pendingProofs = order.payments.filter(p => p.status === "REVIEWING");
  return (
    <Card className="min-w-0 rounded-2xl">
      <CardHeader>
        <CardTitle className="break-all text-lg">{order.orderNo}</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Badge>{orderLabels[order.status]}</Badge>
          <Badge
            variant={
              order.paymentStatus === "REVIEWING" ? "destructive" : "secondary"
            }
          >
            {paymentLabels[order.paymentStatus]}
          </Badge>
          {pendingProofs.length > 0 && (
            <Badge variant="destructive">{pendingProofs.length} 筆待核款</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap justify-between gap-3">
          <p className="text-lg font-semibold text-primary">
            {money(order.amount)}
          </p>
          <p className="text-sm text-muted-foreground">
            {dateTime(order.createdAt)}
          </p>
        </div>
        <p className="break-words text-sm">
          {order.recipientSnapshot
            ? `台灣收件人：${order.recipientSnapshot.name}`
            : "送倉配送，無台灣收件資料"}
        </p>
        <p className="break-words text-sm font-semibold">
          商品：
          {order.items
            .map(
              item =>
                `${item.snapshot.productName} · ${item.snapshot.skuCode} × ${item.quantity}`
            )
            .join("；") || "未提供品項快照"}
        </p>
        <p className="break-words text-sm text-muted-foreground">
          指定倉：
          {order.groups.map(group => group.warehouseSnapshot.name).join("／") ||
            "未提供倉庫快照"}
        </p>
        <p className="text-sm text-muted-foreground">
          {order.groups.length} 個配送批次 · {order.items.length} 個品項
        </p>
        {pendingProofs.some(p => p.proofUrl) && (
          <div className="flex flex-wrap gap-3">
            {pendingProofs
              .filter(p => p.proofUrl)
              .map(p => (
                <a
                  key={p.id}
                  href={p.proofUrl ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border p-1 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <img
                    src={p.proofUrl ?? undefined}
                    alt={
                      p.purpose === "BASE"
                        ? "訂單款項待核憑證"
                        : "附加費補款待核憑證"
                    }
                    className="h-20 w-20 rounded-lg object-contain"
                    loading="lazy"
                  />
                </a>
              ))}
          </div>
        )}
        <Button className={actionClass} onClick={open}>
          查看訂單與處理
        </Button>
      </CardContent>
    </Card>
  );
}
