import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

function OrdersContent() {
  const [page, setPage] = useState(1);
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
  return (
    <>
      <Notice>
        訂單成立後以全額銀行轉帳付款，上傳憑證後等待人工核款。商城暫停購物時，既有訂單仍可繼續處理。
      </Notice>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          共 {orders.data.total} 筆訂單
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
      <div className="space-y-4">
        {orders.data.items.map(order => (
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
                <p className="text-xl font-bold">{money(order.amount)}</p>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href={`/mall/orders/${order.id}`}>查看訂單與付款</Link>
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <Pager
        page={orders.data.page}
        hasMore={orders.data.hasMore}
        busy={orders.isFetching}
        onPage={setPage}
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
