import { useState } from 'react';
import { trpc } from '@/lib/trpc';
import AdminDashboardLayout from '@/components/AdminDashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PaginationBar } from '@/components/StatusBadge';
import { RecoverableSection } from '@/components/RecoverableSection';
import { ReadFreshness } from '@/components/OperationFeedback';
import { useFinancialRead } from './v402WF/useFinancialRead';
import { ShipmentReviewPanel } from './v402WF/ShipmentReviewPanel';
import { TransferReviewPanel } from './v402WF/TransferReviewPanel';
import { decimalLabel } from './v402WF/financeState';
import { TRANSFER_STATUS_MAP, SHIPMENT_STATUS_MAP } from '@/lib/statusMaps';
import { formatDate } from '@/lib/format';

export function ShipmentProofTab() {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const list = useFinancialRead(`proof-list:${page}:20:AWAITING_REVIEW`, () => client.admin.shipments.list.query({ page, limit: 20, status: 'AWAITING_REVIEW', hasProof: true }));
  return <div className="space-y-3">
    <RecoverableSection resourceLabel="付款憑證審核清單" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
      {!list.value?.data.length && <p>目前無待審核的付款憑證</p>}
      {list.value?.data.map(s => <Card key={s.id} className="border-amber-300 bg-amber-50/30"><CardContent className="p-4 flex flex-wrap gap-3 items-center justify-between"><div><h3 className="font-semibold">{s.shipmentNo}</h3><p>應付金額：{decimalLabel(s.totalCost)}</p><p>上傳不代表核款完成，核款與發票分別核對。</p></div><Button onClick={() => setSelected(s.id)}>核對付款憑證</Button></CardContent></Card>)}
    </RecoverableSection>
    <ReadFreshness lastFetchedAt={list.lastFetchedAt} pending={list.pending} failed={!!list.failureKind} />
    <PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
    <Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>付款憑證核對</DialogTitle></DialogHeader>{selected !== null && <ShipmentReviewPanel key={`${list.scope.epoch}:${selected}`} id={selected} onChanged={async () => { await list.reload(); await client.admin.badgeCounts.query(); }} />}</DialogContent></Dialog>
  </div>;
}

export function BankTransferTab() {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<number | null>(null);
  const [sort, setSort] = useState<'created_desc' | 'waiting_oldest'>('created_desc');
  const list = useFinancialRead(`bank:${page}:20:${status}:${sort}`, () => client.admin.transfers.list.query({ page, limit: 20, status: status === 'all' ? undefined : status, sort }));
  return <div className="space-y-3">
    <label>轉帳狀態<select aria-label="轉帳狀態" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="all">全部</option><option value="pending">待審核</option><option value="reviewing">審核中</option><option value="approved">已核准</option><option value="rejected">已拒絕</option></select></label>
    <label>排序<select aria-label="銀行轉帳排序" value={sort} onChange={e => { setSort(e.target.value === 'waiting_oldest' ? 'waiting_oldest' : 'created_desc'); setPage(1); }}><option value="created_desc">建立時間（新到舊）</option><option value="waiting_oldest">等待最久優先（未知時間最後）</option></select></label>
    <p role="status">轉帳須先讀取本次申請的完整條件並二次確認，不會直接核准；海快保留集運憑證受控入口。無可靠關聯的歷史付款保持唯讀。</p>
    <RecoverableSection resourceLabel="銀行轉帳申請" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
      {!list.value?.data.length && <p>尚無轉帳紀錄</p>}
      {list.value?.data.map(t => <Card key={t.id}><CardContent className="p-4 flex flex-wrap gap-3 justify-between"><div><h3>轉帳 #{t.id} <Badge variant="outline">{TRANSFER_STATUS_MAP[t.status]?.label || '待核對'}</Badge></h3><p>金額：{decimalLabel(t.amount)} · 帳號末五碼：{t.accountLast5 || '未提供'}</p><p>{formatDate(t.createdAt)}</p></div><Button variant="outline" onClick={() => setSelected(t.id)}>查看原轉帳紀錄</Button></CardContent></Card>)}
    </RecoverableSection>
    <PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
    <Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>原轉帳核對</DialogTitle></DialogHeader>{selected !== null && <TransferReviewPanel key={`${list.scope.epoch}:${selected}`} id={selected} onChanged={async () => { await list.reload(); await client.admin.badgeCounts.query(); }} />}</DialogContent></Dialog>
  </div>;
}

export function OnlinePaymentTab() {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const list = useFinancialRead(`online:${page}:20:${search}`, () => client.admin.shipments.list.query({ page, limit: 20, onlinePayment: true, search: search || undefined }));
  return <div className="space-y-3"><div className="flex gap-2"><Input aria-label="搜尋線上付款紀錄" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { setSearch(draft.trim()); setPage(1); } }} /><Button onClick={() => { setSearch(draft.trim()); setPage(1); }}>搜尋</Button></div>
    <p>此為既有付款紀錄唯讀核對，不提供新增線上付款入口。</p>
    <RecoverableSection resourceLabel="線上付款紀錄" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
      {!list.value?.data.length && <p>目前無線上付款紀錄</p>}
      {list.value?.data.map(s => <Card key={s.id}><CardContent className="p-4"><h3>{s.shipmentNo}</h3><p>金額：{decimalLabel(s.totalCost)}</p><p>貨態：{SHIPMENT_STATUS_MAP[s.status]?.label || '待確認'}</p><p>付款時間：{s.paymentProofUploadedAt ? formatDate(s.paymentProofUploadedAt) : '未提供'}</p><Button variant="ghost" asChild><a href={`/admin/shipments?id=${s.id}`}>查看集運單</a></Button></CardContent></Card>)}
    </RecoverableSection><PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
  </div>;
}

export default function AdminTransfers() {
  const client = trpc.useUtils().client;
  const counts = useFinancialRead('transfer-badge-counts', () => client.admin.badgeCounts.query());
  return <AdminDashboardLayout><div className="space-y-4"><h1 className="text-2xl font-bold">轉帳對帳</h1><p>請核對原付款身份、憑證與入帳證據；不承諾發票一定完成。</p><Tabs defaultValue="proof"><TabsList><TabsTrigger value="proof">付款憑證審核</TabsTrigger><TabsTrigger value="bank">銀行轉帳申請</TabsTrigger><TabsTrigger value="online">線上付款記錄</TabsTrigger></TabsList><TabsContent value="proof"><ShipmentProofTab key={`proof:${counts.scope.epoch}`} /></TabsContent><TabsContent value="bank"><BankTransferTab key={`bank:${counts.scope.epoch}`} /></TabsContent><TabsContent value="online"><OnlinePaymentTab key={`online:${counts.scope.epoch}`} /></TabsContent></Tabs></div></AdminDashboardLayout>;
}
