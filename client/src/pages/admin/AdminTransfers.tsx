import { UiText } from '@/components/UiText';
import { useCallback, useState } from 'react';
import { trpc } from '@/lib/trpc';
import AdminDashboardLayout from '@/components/AdminDashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { PaginationBar } from '@/components/StatusBadge';
import { RecoverableSection } from '@/components/RecoverableSection';
import { ReadFreshness } from '@/components/OperationFeedback';
import { AdminRecordShell, AdminRuleHelp, AdminWorkSections } from '@/components/admin/AdminWorkspaces';
import { EMPTY_TRANSFER_WORKSPACE, TransferCaseSummary, type TransferWorkspaceState } from '@/components/admin/workspace-20-review';
import { useFinancialRead } from './v402WF/useFinancialRead';
import { ShipmentReviewPanel } from './v402WF/ShipmentReviewPanel';
import { TransferReviewPanel } from './v402WF/TransferReviewPanel';
import { decimalLabel } from './v402WF/financeState';
import { TRANSFER_STATUS_MAP, SHIPMENT_STATUS_MAP } from '@/lib/statusMaps';
import { formatDate } from '@/lib/format';

export function ShipmentProofTab({ onWorkspaceState }: { onWorkspaceState?: (state: TransferWorkspaceState) => void } = {}) {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [workspace, setWorkspace] = useState(EMPTY_TRANSFER_WORKSPACE);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const list = useFinancialRead(`proof-list:${page}:20:AWAITING_REVIEW:${search}`, () => client.admin.shipments.list.query({ page, limit: 20, status: 'AWAITING_REVIEW', hasProof: true, search: search || undefined }));
  const reportState = useCallback((state: TransferWorkspaceState) => { setWorkspace(state); onWorkspaceState?.(state); }, [onWorkspaceState]);
  return <div className="space-y-3">
    <div hidden={selected !== null} inert={selected !== null ? true : undefined} className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); setSearch(draft.trim()); setPage(1); }}><Input aria-label="搜尋付款憑證集運單" placeholder="搜尋原集運單或會員" value={draft} onChange={e => setDraft(e.target.value)} /><Button type="submit">搜尋憑證</Button></form>
      <RecoverableSection resourceLabel="付款憑證審核清單" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
        {!list.value?.data.length && <p>目前無待審核的付款憑證</p>}
        {list.value?.data.map(s => <Card key={s.id} className="border-amber-300 bg-amber-50/30"><CardContent className="p-4 flex flex-wrap gap-3 items-center justify-between"><div><h3 className="font-semibold">{s.shipmentNo}</h3><p>應付金額：{decimalLabel(s.totalCost)}</p><p><UiText id="copy.6a42b8d4cbc3a647839d" fallback="上傳不代表核款完成，核款與發票分別核對。" /></p></div><Button onClick={() => setSelected(s.id)}>核對付款憑證</Button></CardContent></Card>)}
      </RecoverableSection>
      <ReadFreshness lastFetchedAt={list.lastFetchedAt} pending={list.pending} failed={!!list.failureKind} />
      <PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
    </div>
    {selected !== null && <AdminRecordShell title="付款憑證核對" summary="先查原憑證與金額，再核准或退回；歷史與本次結果分開查看。" dirty={workspace.dirty} blocked={workspace.blocked} onBack={() => { setSelected(null); reportState(EMPTY_TRANSFER_WORKSPACE); }}>
      <ShipmentReviewPanel key={`${list.scope.epoch}:${selected}`} id={selected} onWorkspaceState={reportState} onChanged={async () => { await list.reload(); await client.admin.badgeCounts.query(); }} />
    </AdminRecordShell>}
  </div>;
}

export function BankTransferTab({ onWorkspaceState }: { onWorkspaceState?: (state: TransferWorkspaceState) => void } = {}) {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<number | null>(null);
  const [workspace, setWorkspace] = useState(EMPTY_TRANSFER_WORKSPACE);
  const [sort, setSort] = useState<'created_desc' | 'waiting_oldest'>('created_desc');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const list = useFinancialRead(`bank:${page}:20:${status}:${sort}:${search}`, () => client.admin.transfers.list.query({ page, limit: 20, status: status === 'all' ? undefined : status, sort, search: search || undefined }));
  const reportState = useCallback((state: TransferWorkspaceState) => { setWorkspace(state); onWorkspaceState?.(state); }, [onWorkspaceState]);
  return <div className="space-y-3">
    <div hidden={selected !== null} inert={selected !== null ? true : undefined} className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); setSearch(draft.trim()); setPage(1); }}><Input aria-label="搜尋銀行轉帳申請" placeholder="搜尋原轉帳資料" value={draft} onChange={e => setDraft(e.target.value)} /><Button type="submit">搜尋轉帳</Button></form>
      <div className="flex flex-wrap gap-4">
        <label>轉帳狀態<select aria-label="轉帳狀態" className="ml-2 min-h-11 rounded border bg-background px-2" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="all">全部</option><option value="pending">待審核</option><option value="reviewing">審核中</option><option value="approved">已核准</option><option value="rejected">已拒絕</option></select></label>
        <label>排序<select aria-label="銀行轉帳排序" className="ml-2 min-h-11 max-w-full rounded border bg-background px-2" value={sort} onChange={e => { setSort(e.target.value === 'waiting_oldest' ? 'waiting_oldest' : 'created_desc'); setPage(1); }}><option value="created_desc">建立時間（新到舊）</option><option value="waiting_oldest"><UiText id="copy.e03b5b3718886463b9d4" fallback="等待最久優先（未知時間最後）" /></option></select></label>
      </div>
      <AdminRuleHelp title="轉帳資料核對"><UiText id="copy.17c57777d8b02a8bcd2d" fallback="轉帳須先讀取本次申請的完整條件並二次確認，不會直接核准；海快保留集運憑證受控入口。無可靠關聯的歷史付款保持唯讀。" /></AdminRuleHelp>
      <RecoverableSection resourceLabel="銀行轉帳申請" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
        {!list.value?.data.length && <p>尚無轉帳紀錄</p>}
        {list.value?.data.map(t => <Card key={t.id}><CardContent className="p-4 flex flex-wrap gap-3 justify-between"><div><h3>轉帳 #{t.id} <Badge variant="outline">{TRANSFER_STATUS_MAP[t.status]?.label || '待核對'}</Badge></h3><p>金額：{decimalLabel(t.amount)} · 帳號末五碼：{t.accountLast5 || '未提供'}</p><p>{formatDate(t.createdAt)}</p></div><Button variant="outline" onClick={() => setSelected(t.id)}>查看原轉帳紀錄</Button></CardContent></Card>)}
      </RecoverableSection>
      <PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
    </div>
    {selected !== null && <AdminRecordShell title="原轉帳核對" summary="會員、原單與金額保持可查；核准與退回仍需原條件及二次確認。" dirty={workspace.dirty} blocked={workspace.blocked} onBack={() => { setSelected(null); reportState(EMPTY_TRANSFER_WORKSPACE); }}>
      <TransferReviewPanel key={`${list.scope.epoch}:${selected}`} id={selected} onWorkspaceState={reportState} onChanged={async () => { await list.reload(); await client.admin.badgeCounts.query(); }} />
    </AdminRecordShell>}
  </div>;
}

export function OnlinePaymentTab() {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const list = useFinancialRead(`online:${page}:20:${search}`, () => client.admin.shipments.list.query({ page, limit: 20, onlinePayment: true, search: search || undefined }));
  const picked = list.value?.data.find(s => s.id === selected);
  return <div className="space-y-3">
    <div hidden={selected !== null} inert={selected !== null ? true : undefined} className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); setSearch(draft.trim()); setPage(1); }}><Input aria-label="搜尋線上付款紀錄" value={draft} onChange={e => setDraft(e.target.value)} /><Button type="submit">搜尋</Button></form>
      <p><UiText id="copy.6bafa66e9fad75b20708" fallback="此為既有付款紀錄唯讀核對，不提供新增線上付款入口。" /></p>
      <RecoverableSection resourceLabel="線上付款紀錄" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
        {!list.value?.data.length && <p>目前無線上付款紀錄</p>}
        {list.value?.data.map(s => <Card key={s.id}><CardContent className="p-4 space-y-2"><h3>{s.shipmentNo}</h3><p>金額：{decimalLabel(s.totalCost)}</p><p>貨態：{SHIPMENT_STATUS_MAP[s.status]?.label || '待確認'}</p><p>付款時間：{s.paymentProofUploadedAt ? formatDate(s.paymentProofUploadedAt) : '未提供'}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setSelected(s.id)}>查看付款紀錄</Button><Button variant="ghost" asChild><a href={`/admin/shipments?id=${s.id}`}>查看集運單</a></Button></div></CardContent></Card>)}
      </RecoverableSection><PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
    </div>
    {selected !== null && <AdminRecordShell title="線上付款紀錄（唯讀）" onBack={() => setSelected(null)}>
      {picked ? <TransferCaseSummary record={picked.shipmentNo} member={picked.userMemberNo || '未提供'} amount={`金額：${decimalLabel(picked.totalCost)}`} status={SHIPMENT_STATUS_MAP[picked.status]?.label || '待確認'}><p>付款時間：{picked.paymentProofUploadedAt ? formatDate(picked.paymentProofUploadedAt) : '未提供'}</p><a href={`/admin/shipments?id=${picked.id}`} className="underline">查看原集運單</a></TransferCaseSummary> : <p role="status">本頁尚未取得此筆紀錄，請返回原清單重新查詢。</p>}
      <p>此處只查原付款紀錄，不提供核款、退款或新增付款。</p>
    </AdminRecordShell>}
  </div>;
}

export default function AdminTransfers() {
  const client = trpc.useUtils().client;
  const counts = useFinancialRead('transfer-badge-counts', () => client.admin.badgeCounts.query());
  const [proofWorkspace, setProofWorkspace] = useState(EMPTY_TRANSFER_WORKSPACE);
  const [bankWorkspace, setBankWorkspace] = useState(EMPTY_TRANSFER_WORKSPACE);
  return <AdminDashboardLayout><div className="space-y-4"><h1 className="text-2xl font-bold">轉帳對帳</h1><p><UiText id="copy.655d5b5b9c4d33d357ff" fallback="請核對原付款身份、憑證與入帳證據；不承諾發票一定完成。" /></p>
    <AdminWorkSections initial="proof" label="付款來源" beforeSelect={() => !proofWorkspace.blocked && !bankWorkspace.blocked} sections={[
      { id: 'proof', label: '付款憑證審核', content: <ShipmentProofTab key={`proof:${counts.scope.epoch}`} onWorkspaceState={setProofWorkspace} /> },
      { id: 'bank', label: '銀行轉帳申請', content: <BankTransferTab key={`bank:${counts.scope.epoch}`} onWorkspaceState={setBankWorkspace} /> },
      { id: 'online', label: '線上付款記錄', content: <OnlinePaymentTab key={`online:${counts.scope.epoch}`} /> },
    ]} />
    {(proofWorkspace.blocked || bankWorkspace.blocked) && <p role="alert">本案處理中或結果待確認，請先查詢原操作結果；不會切換來源或重複核款。</p>}
  </div></AdminDashboardLayout>;
}
