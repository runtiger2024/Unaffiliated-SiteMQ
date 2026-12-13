import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/StatusBadge";
import { RecoverableSection } from "@/components/RecoverableSection";
import { ReadFreshness } from "@/components/OperationFeedback";
import { AdminShipmentRefundPanel } from "@/components/shipmentActions/AdminShipmentRefundPanel";
import { PAYMENT_STATUS_MAP } from "@/lib/statusMaps";
import { formatDate } from "@/lib/format";
import { useFinancialRead } from "./v402WF/useFinancialRead";
import { decimalLabel } from "./v402WF/financeState";

const METHODS: Record<string, string> = { credit_card: "信用卡", newebpay_credit: "藍新信用卡", atm: "ATM 轉帳", cvs_code: "超商代碼", barcode: "超商條碼", transfer: "銀行轉帳" };
const TYPES: Record<string, string> = { shipment: "集運單", wallet_topup: "歷史錢包儲值", furniture: "傢俱訂單" };
export default function AdminPayments() {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [refundShipmentId, setRefundShipmentId] = useState<number | null>(null);
  const list = useFinancialRead(`payments:${JSON.stringify({ page, limit: 20, status, type, search, startDate, endDate })}`, () => client.admin.payments.list.query({ page, limit: 20, status: status === "all" ? undefined : status, relatedType: type === "all" ? undefined : type, search: search || undefined, startDate: startDate || undefined, endDate: endDate || undefined }));
  return <AdminDashboardLayout><div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap justify-between gap-3"><div><h1 className="text-2xl font-bold">付款管理</h1><p>核對付款、轉帳憑證與原路刷退進度。</p></div><Badge variant="outline">共 {list.value?.total ?? 0} 筆</Badge></div>
    <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3">付款與退款依原交易結果確認，不能直接改成已付款或已退款。信用卡取消單請先完成取消與原票作廢，再從原單辦理刷退。</p>
    <Button variant="outline" className="min-h-11 h-auto whitespace-normal" asChild><a href="/admin/transfers">前往付款憑證核對</a></Button>
    <div className="flex min-w-0 flex-wrap gap-3">
      <Input className="min-w-0" aria-label="搜尋付款紀錄" placeholder="搜尋會員姓名、編號、Email" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { setSearch(draft.trim()); setPage(1); } }} />
      <Button className="min-h-11 h-auto whitespace-normal" onClick={() => { setSearch(draft.trim()); setPage(1); }}>搜尋</Button>
      <label className="min-w-0">狀態<select className="min-h-11 max-w-full" aria-label="付款狀態" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="all">全部</option><option value="pending">處理中</option><option value="paid">已付款</option><option value="failed">失敗</option><option value="refunded">已退款</option><option value="cancelled">已取消</option></select></label>
      <label className="min-w-0">類型<select className="min-h-11 max-w-full" aria-label="付款類型" value={type} onChange={e => { setType(e.target.value); setPage(1); }}><option value="all">全部</option><option value="shipment">集運單</option><option value="wallet_topup">歷史錢包紀錄（唯讀）</option><option value="furniture">傢俱訂單</option></select></label>
      <Input className="min-w-0" type="date" aria-label="開始日期" value={startDate} onChange={e => { setStartDate(e.target.value); setPage(1); }} />
      <Input className="min-w-0" type="date" aria-label="結束日期" value={endDate} onChange={e => { setEndDate(e.target.value); setPage(1); }} />
      <Button variant="ghost" className="min-h-11 h-auto whitespace-normal" onClick={() => { setSearch(""); setDraft(""); setStatus("all"); setType("all"); setStartDate(""); setEndDate(""); setPage(1); setRefundShipmentId(null); }}>清除篩選</Button>
    </div>
    <RecoverableSection resourceLabel="付款紀錄" phase={list.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
      {!list.value?.data.length && <Card><CardContent className="p-8 text-center">尚無付款紀錄</CardContent></Card>}
      {list.value?.data.map(p => <Card key={p.id}><CardContent className="min-w-0 space-y-4 p-4">
        <div className="flex min-w-0 flex-wrap justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h3>{METHODS[p.paymentMethod] || "原付款紀錄"} <Badge variant="outline">{PAYMENT_STATUS_MAP[p.status]?.label || "待核對"}</Badge> · {TYPES[p.relatedType] || "原業務紀錄"}</h3>
            <p>{p.userName || "會員姓名未提供"} · 會員編號 {p.userMemberNo || "未提供"}</p>
            <p>金流訂單號：{p.merchantTradeNo}</p>
            <p>建立時間：{p.createdAt ? formatDate(p.createdAt) : "未提供"} · 付款時間：{p.paymentDate ? formatDate(p.paymentDate) : "未提供"}</p>
            {p.errorMessage && <p>付款結果需核對，請查看原紀錄。</p>}
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-xl font-bold">{decimalLabel(p.amount)}</p>
            <p>已確認退款：{decimalLabel(p.refundAmount ?? "0")}</p>
            {p.relatedType === "shipment" && p.relatedId && <div className="flex flex-wrap gap-2">
              <Button variant="ghost" className="min-h-11 h-auto whitespace-normal" asChild><a href={`/admin/shipments?id=${p.relatedId}`}>查看集運單</a></Button>
              {["credit_card", "newebpay_credit"].includes(p.paymentMethod) && p.paymentGateway === "newebpay" && <Button variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={() => setRefundShipmentId(id => id === p.relatedId ? null : p.relatedId!)}>{refundShipmentId === p.relatedId ? "收合刷退進度" : "原單刷退／進度"}</Button>}
            </div>}
          </div>
        </div>
        {p.relatedType === "shipment" && p.relatedId === refundShipmentId && <AdminShipmentRefundPanel shipmentId={p.relatedId!} onChanged={list.reload} />}
      </CardContent></Card>)}
    </RecoverableSection>
    <ReadFreshness lastFetchedAt={list.lastFetchedAt} pending={list.pending} failed={!!list.failureKind} />
    <PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
  </div></AdminDashboardLayout>;
}
