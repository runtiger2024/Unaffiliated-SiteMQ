import { UiText } from "@/components/UiText";
import { CustomerFilterSelect } from "@/components/CustomerFilterSelect";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { MallOrderSummaryDTO } from "@shared/mall";
import {
  Empty,
  ErrorState,
  Loading,
  MallAccountGate,
  MallShell,
  Notice,
  Pager,
  panelClass,
} from "./components";
import { dateText, money, orderLabel, paymentLabel } from "./helpers";

function OrderProducts({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const detail = trpc.mall.order.useQuery(
    { id },
    { enabled: open, staleTime: 0 }
  );
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="ghost"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="min-h-11"
      >
        {open ? "收起商品明細" : "查看商品明細"}
      </Button>
      {open &&
        (detail.isLoading ? (
          <Loading text="載入成立時商品明細…" />
        ) : detail.error ? (
          <ErrorState
            retry={() => void detail.refetch()}
            text="暫時無法載入商品明細，請重試或查看訂單詳情。"
          />
        ) : detail.data ? (
          <ul className="space-y-1 text-sm">
            {detail.data.items.map(item => (
              <li key={item.id}>
                {item.snapshot.productName} · {item.quantity} 件
              </li>
            ))}
          </ul>
        ) : (
          <Notice><UiText id="copy.6bf13de03e08efa7a58a" fallback={"尚未取得商品明細，請查看訂單詳情。"} /></Notice>
        ))}
    </div>
  );
}
type OrderTab = "ALL" | "PAYMENT" | "REVIEW" | "PROCESSING" | "COMPLETED";
const tabs: { value: OrderTab; label: string }[] = [
  { value: "ALL", label: "全部" },
  { value: "PAYMENT", label: "待轉帳" },
  { value: "REVIEW", label: "待核款" },
  { value: "PROCESSING", label: "處理中" },
  { value: "COMPLETED", label: "已完成" },
];
export function matchesOrderTab(
  order: MallOrderSummaryDTO,
  tab: OrderTab
): boolean {
  if (tab === "ALL") return true;
  if (tab === "COMPLETED") return order.status === "COMPLETED";
  if (order.status !== "OPEN") return false;
  if (tab === "PAYMENT")
    return ["PENDING", "REJECTED"].includes(order.paymentStatus);
  if (tab === "REVIEW") return order.paymentStatus === "REVIEWING";
  return order.paymentStatus === "APPROVED";
}
function OrdersContent() {
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<OrderTab>("ALL");
  const input = useMemo(() => ({ page, limit: 15 }), [page]);
  const orders = trpc.mall.orders.useQuery(input, {
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  if (orders.isLoading) return <Loading />;
  if (orders.error) return <ErrorState retry={() => void orders.refetch()} />;
  if (!orders.data?.items.length)
    return (
      <Empty title="尚無採購訂單">
        <Button asChild className="min-h-12">
          <Link href="/mall">前往商城</Link>
        </Button>
      </Empty>
    );
  const visible = orders.data.items.filter(order =>
    matchesOrderTab(order, tab)
  );
  return (
    <>
      <Notice><UiText id="copy.c03cb59618dd4787fb20" fallback={"訂單成立後以全額銀行轉帳付款，上傳憑證後等待人工核款。商城暫停購物時，既有訂單仍可繼續處理。"} /></Notice>
      <CustomerFilterSelect label="本頁訂單狀態篩選" value={tab} options={tabs} onChange={setTab} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          共 {orders.data.total}<UiText id="copy.3a95f6bade8866f2207f" fallback={"筆訂單 · 狀態切換僅篩選本頁，顯示"} />{" "}
          {visible.length} 筆
        </p>
        <Button
          variant="outline"
          disabled={orders.isFetching}
          onClick={() => void orders.refetch()}
          className="min-h-11"
        >
          更新狀態
        </Button>
      </div>
      {visible.length === 0 ? (
        <Empty title="本頁沒有此狀態的訂單">
          <p className="text-sm text-muted-foreground"><UiText id="copy.c875297f7b530d3759ad" fallback={"可切換「全部」或查看其他頁，不代表所有訂單皆無此狀態。"} /></p>
          <Button variant="outline" onClick={() => setTab("ALL")}>
            查看本頁全部
          </Button>
        </Empty>
      ) : (
        <div className="space-y-4">
          {visible.map(order => (
            <article key={order.id} className={panelClass}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-3">
                  <Link
                    href={`/mall/orders/${order.id}`}
                    className="break-all font-semibold text-primary"
                  >
                    {order.orderNo}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    成立時間：{dateText(order.createdAt)}
                  </p>
                  <OrderProducts id={order.id} />
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{orderLabel[order.status]}</Badge>
                    <Badge
                      variant={
                        order.paymentStatus === "APPROVED"
                          ? "secondary"
                          : "outline"
                      }
                    >
                      {paymentLabel[order.paymentStatus]}
                    </Badge>
                  </div>
                  {order.expiresAt && order.status === "OPEN" && (
                    <p className="text-sm text-muted-foreground">
                      付款期限：{dateText(order.expiresAt)}
                    </p>
                  )}
                </div>
                <div className="space-y-3 sm:text-right">
                  <p className="text-xs text-muted-foreground">商品訂單金額</p>
                  <p className="mall-price text-xl font-bold">
                    {money(order.amount)}
                  </p>
                  <Button asChild variant="outline" className="min-h-11">
                    <Link href={`/mall/orders/${order.id}`}>
                      查看訂單與付款
                    </Link>
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <Pager
        page={orders.data.page}
        hasMore={orders.data.hasMore}
        busy={orders.isFetching}
        onPage={next => {
          setPage(next);
          setTab("ALL");
        }}
      />
    </>
  );
}
export default function Orders() {
  return (
    <MallShell title="我的採購訂單">
      <MallAccountGate>
        <OrdersContent />
      </MallAccountGate>
    </MallShell>
  );
}
