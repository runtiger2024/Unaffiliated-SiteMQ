import { useState } from "react";
import { trpc } from "@/lib/trpc";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RecoverableSection } from "@/components/RecoverableSection";
import { SupportSummary } from "@/components/SupportSummary";
import { useWSRead, useWSSession, moneyText, formatShipmentInstant } from "@/lib/v402WS/state";
const labels: Record<string, string> = { issued: "已開立", voided: "已作廢", allowance: "已有折讓紀錄", error: "結果待財務核對", pending: "處理中", issuing: "結果待確認" };
export default function Invoices() {
  const session = useWSSession();
  return <UserDashboardLayout>{session.accountId === null ? <p>請登入後查看本人發票。</p> : <InvoicesContent key={`${session.accountId}:${session.epoch}`} />}</UserDashboardLayout>;
}
export function InvoicesContent() {
  const session = useWSSession(); const utils = trpc.useUtils(); const [search, setSearch] = useState(""); const [page, setPage] = useState(1);
  const read = useWSRead(`invoices:${page}:20`, () => utils.invoice.list.fetch({ page, limit: 20 }));
  const invoices = read.value?.data ?? [];
  const filtered = invoices.filter(inv => !search || inv.invoiceNumber?.includes(search) || inv.buyerName?.includes(search));
  return <div className="space-y-5"><h1 className="text-2xl font-bold">我的發票</h1><p>只顯示本人已記錄的票面；開立結果未確認時請聯絡客服。</p>
    <Button variant="outline" disabled={read.pending} onClick={() => { void read.reload(); }}>重新讀取發票</Button>
    <label className="block">搜尋本頁發票號碼或買受人<Input value={search} onChange={event => setSearch(event.target.value)} placeholder="發票號碼或買受人" /></label>
    <RecoverableSection phase={read.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={read.hasConfirmedData} pending={read.pending} failureKind={read.failureKind} onRetryRead={read.reload} resourceLabel="發票" resetKey={`${session.epoch}:${page}`}>
      {filtered.length ? filtered.map(inv => <Card key={inv.id}><CardContent className="p-4 space-y-2"><h2 className="font-semibold">{inv.invoiceNumber ?? "尚未確認配號"}</h2><p>狀態：{inv.status === "issued" && !inv.invoiceNumber ? "結果待確認" : labels[inv.status] ?? "結果待確認"}</p><p>買受人：{inv.buyerName ?? "未提供"}</p>{inv.buyerIdentifier && !/^0+$/.test(inv.buyerIdentifier) && <p>統編：{inv.buyerIdentifier}</p>}<p>含稅金額：{moneyText(inv.totalAmount)}</p><p>未稅金額：{moneyText(inv.salesAmount)}</p><p>稅額：{moneyText(inv.taxAmount)}</p><p>開立日期：{formatShipmentInstant(inv.invoiceDate) ?? "未提供"}</p><p>{inv.status === "error" ? "發票結果待財務核對，請聯絡客服。款項狀態不因本次讀取改變。" : inv.status === "issued" && inv.invoiceNumber ? "電子發票已開立。" : "請以目前已記錄的票面與狀態為準。"}</p>{inv.status === "error" && <SupportSummary screenLabel="我的發票" resetKey={`${session.epoch}:${inv.id}`} />}</CardContent></Card>) : <p>{search ? "本頁沒有符合搜尋的發票" : "目前沒有發票紀錄"}</p>}
    </RecoverableSection>
    {read.value && <div className="flex items-center gap-3"><Button variant="outline" disabled={page <= 1 || read.pending} onClick={() => setPage(n => n - 1)}>上一頁</Button><span>第 {page} 頁，共 {read.value.total} 筆</span><Button variant="outline" disabled={page * 20 >= read.value.total || read.pending} onClick={() => setPage(n => n + 1)}>下一頁</Button></div>}
  </div>;
}
