import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import AdminDashboardLayout from '@/components/AdminDashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { INVOICE_STATUS_MAP } from '@/lib/statusMaps';
import { PaginationBar } from '@/components/StatusBadge';
import { formatDate } from '@/lib/format';
import { RecoverableSection } from '@/components/RecoverableSection';
import { ReadFreshness } from '@/components/OperationFeedback';
import { AdminActionBar, AdminRecordShell, AdminRuleHelp } from '@/components/admin/AdminWorkspaces';
import { legacyInvoiceDraftDirty, type InvoiceWork } from '@/components/admin/workspace-19-invoice-policy';
import { InvoiceReviewPanel } from './v402WF/InvoiceReviewPanel';
import { decimalLabel, invoiceResultMessage, safeOperationError } from './v402WF/financeState';
import { useFinancialRead } from './v402WF/useFinancialRead';
import { isCurrentWebSession, registerWebSessionCleaner } from '@/lib/v402W0/session';

interface AllowanceItem { description: string; quantity: number; unitPrice: number; amount: number }
const emptyForm = () => ({ orderId: '', buyerIdentifier: '', buyerName: '', buyerEmail: '', amount: '', mainRemark: '' });
export default function AdminInvoices() {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [initialWork, setInitialWork] = useState<InvoiceWork>('review');
  const list = useFinancialRead(`invoices:${page}:20:${statusFilter}:${search}`, () => client.admin.invoices.list.query({ page, limit: 20, status: statusFilter === 'all' ? undefined : statusFilter, search: search || undefined }));
  const stats = useFinancialRead('invoice-stats', () => client.admin.invoices.stats.query());
  const allowances = useFinancialRead(`invoice-allowances:${reviewId}`, () => client.admin.invoices.allowances.query({ invoiceId: reviewId! }), reviewId !== null);
  const [action, setAction] = useState<'issue' | 'void' | 'allowance' | null>(null);
  const [targetId, setTargetId] = useState<number | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [allowanceReason, setAllowanceReason] = useState('');
  const reason = action === 'void' ? voidReason : allowanceReason;
  const [issueForm, setIssueForm] = useState(emptyForm);
  const [items, setItems] = useState<AllowanceItem[]>([{ description: '折讓', quantity: 1, unitPrice: 0, amount: 0 }]);
  const initialItems = useRef(items);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const originalResult = useFinancialRead(`invoice-original-result:${targetId}:${issueForm.orderId}`, async () => targetId ? [await client.admin.invoices.getById.query({ id: targetId })] : (await client.admin.invoices.list.query({ page: 1, limit: 20, search: issueForm.orderId.trim() || undefined })).data, unknown);
  const [confirmation, setConfirmation] = useState<'issue' | 'void' | 'allowance' | null>(null);
  const [resultMessage, setResultMessage] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const lock = useRef(false);
  const alive = useRef(true);
  const scope = list.scope;
  useEffect(() => {
    alive.current = true;
    const clear = () => { lock.current = false; setUnknown(false); setBusy(false); setAction(null); setTargetId(null); setVoidReason(''); setAllowanceReason(''); setIssueForm(emptyForm()); setItems([]); setReviewId(null); setConfirmation(null); setResultMessage(''); };
    const unregister = registerWebSessionCleaner(clear);
    return () => { alive.current = false; unregister(); };
  }, [scope.epoch]);
  const current = () => alive.current && isCurrentWebSession(scope);
  const open = (next: 'issue' | 'void' | 'allowance', id?: number, total?: string) => {
    if (!current() || unknown || lock.current) return;
    setAction(next); setTargetId(id ?? null); setVoidReason(''); setAllowanceReason(''); setConfirmation(null); setResultMessage('');
    if (next === 'allowance') { const amount = Number(total); const rows = [{ description: '折讓', quantity: 1, unitPrice: Number.isFinite(amount) ? amount : 0, amount: Number.isFinite(amount) ? amount : 0 }]; initialItems.current = rows; setItems(rows); }
  };
  const selectInvoice = (id: number, total: string, work: InvoiceWork) => {
    if (!current() || unknown || lock.current) return;
    open('allowance', id, total);
    setAction(null); setReviewId(id); setInitialWork(work);
  };
  const back = () => { setReviewId(null); setAction(null); setTargetId(null); setVoidReason(''); setAllowanceReason(''); setIssueForm(emptyForm()); setConfirmation(null); };
  const submitLegacy = async () => {
    if (!current() || lock.current || unknown || !action || confirmation !== action) return;
    if (action !== 'issue' && !reason.trim()) return;
    const amt = Number(issueForm.amount);
    if (action === 'issue' && (!issueForm.orderId.trim() || !Number.isFinite(amt) || amt <= 0)) return;
    lock.current = true; setBusy(true);
    try {
      if (action === 'issue') {
        const result = await client.admin.invoices.issue.mutate({ orderId: issueForm.orderId.trim(), buyerIdentifier: issueForm.buyerIdentifier, buyerName: issueForm.buyerName, buyerEmail: issueForm.buyerEmail, mainRemark: issueForm.mainRemark, items: [{ description: '理貨費', quantity: 1, unitPrice: amt, amount: amt }] });
        if (!current()) return;
        const evidence = invoiceResultMessage(result); setResultMessage(evidence.message);
        if (!evidence.confirmed) { setUnknown(true); toast.info(evidence.message); return; }
        toast.success(evidence.message);
      } else if (action === 'void' && targetId) {
        const result = await client.admin.invoices.void.mutate({ id: targetId, reason: reason.trim() });
        if (!current()) return;
        if (result.success !== true) { setUnknown(true); setResultMessage('作廢結果仍待核對，勿重複操作。'); toast.info('作廢結果仍待核對，勿重複操作。'); return; }
        setResultMessage('發票已作廢'); toast.success('發票已作廢');
      } else if (action === 'allowance' && targetId) {
        const result = await client.admin.invoices.allowance.mutate({ invoiceId: targetId, items: items.filter(item => item.description.trim() && item.amount > 0), reason: reason.trim() });
        if (!current()) return;
        if (result.success !== true || !result.allowanceNumber) { setUnknown(true); setResultMessage('折讓結果仍待核對，勿重複操作。'); toast.info('折讓結果仍待核對，勿重複操作。'); return; }
        setResultMessage(`折讓已開立：${result.allowanceNumber}`); toast.success(`折讓已開立：${result.allowanceNumber}`);
      } else return;
      if (current()) {
        setConfirmation(null);
        if (action === 'issue') setIssueForm(emptyForm());
        else { setAction(null); if (action === 'void') setVoidReason(''); else { setAllowanceReason(''); initialItems.current = items; } }
        setRefreshVersion(v => v + 1); await list.reload(); await stats.reload(); await allowances.reload();
      }
    } catch (error) { if (current()) { setUnknown(true); setResultMessage(safeOperationError(error)); toast.error(safeOperationError(error)); } }
    finally { if (current()) { lock.current = false; setBusy(false); setConfirmation(null); } }
  };
  const issueDirty = legacyInvoiceDraftDirty('issue', { issueForm, reason: '', items, initialItems: initialItems.current });
  const adjustmentDirty = legacyInvoiceDraftDirty('void', { issueForm, reason: voidReason, items, initialItems: initialItems.current }) || legacyInvoiceDraftDirty('allowance', { issueForm, reason: allowanceReason, items, initialItems: initialItems.current });
  const unknownNotice = unknown && <div role="alert" className="rounded border p-3 space-y-2">原作業結果尚未確認，保留本次表單並鎖定重送。請先核對原發票紀錄；查無不代表未送出。<Button type="button" variant="outline" onClick={() => { void originalResult.reload(); setRefreshVersion(v => v + 1); }}>更新原發票紀錄</Button><RecoverableSection resourceLabel="本次原發票紀錄" phase={originalResult.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={originalResult.hasConfirmedData} failureKind={originalResult.failureKind} pending={originalResult.pending} onRetryRead={originalResult.reload} resetKey={originalResult.fullKey}>{originalResult.value?.filter(invoice => targetId ? invoice.id === targetId : invoice.orderNo === issueForm.orderId.trim()).map(invoice => <p key={invoice.id}>{invoice.orderNo} · {invoice.invoiceNumber || '發票號碼尚未確認'} · {INVOICE_STATUS_MAP[invoice.status]?.label || '待核對'}</p>)}</RecoverableSection></div>;
  const adjustmentForm = (kind: 'void' | 'allowance') => <div className="space-y-3">
    <p>{kind === 'void' ? '作廢本張原發票，請核對票號與原因後確認。' : '依本張原發票開立折讓，請核對品項、金額與原因後確認。'}</p>
    <Label>{kind === 'void' ? '作廢原因' : '折讓原因'}<Textarea aria-label={kind === 'void' ? '發票作廢原因' : '發票折讓原因'} placeholder="請填寫原因" maxLength={1000} value={kind === 'void' ? voidReason : allowanceReason} disabled={busy || unknown} onChange={e => { if (kind === 'void') setVoidReason(e.target.value); else setAllowanceReason(e.target.value); }} /></Label>
    {kind === 'allowance' && <div className="space-y-3">{items.map((item, index) => <div key={index} className="grid gap-2 rounded border p-3 sm:grid-cols-2"><Label>折讓品名<Input aria-label={`折讓品名${index}`} value={item.description} disabled={busy || unknown} onChange={e => setItems(rows => rows.map((r, i) => i === index ? { ...r, description: e.target.value } : r))} /></Label>{(['quantity', 'unitPrice', 'amount'] as const).map(key => <Label key={key}>{({ quantity: '數量', unitPrice: '單價', amount: '折讓金額' })[key]}<Input type="number" aria-label={`折讓${key}${index}`} value={item[key]} disabled={busy || unknown} onChange={e => setItems(rows => rows.map((r, i) => i === index ? { ...r, [key]: Number(e.target.value) } : r))} /></Label>)}<Button type="button" variant="ghost" disabled={busy || unknown} onClick={() => setItems(rows => rows.filter((_, i) => i !== index))}>移除品項</Button></div>)}<Button type="button" variant="outline" disabled={busy || unknown} onClick={() => setItems(rows => [...rows, { description: '', quantity: 1, unitPrice: 0, amount: 0 }])}>新增品項</Button></div>}
    <AdminActionBar status={resultMessage || undefined}><Button type="button" disabled={busy || unknown || action !== kind || !(kind === 'void' ? voidReason : allowanceReason).trim()} onClick={() => setConfirmation(kind)}>{kind === 'void' ? '核對後作廢發票' : '核對後開立折讓'}</Button></AdminActionBar>
  </div>;
  return <AdminDashboardLayout><div className="min-w-0 space-y-6">
    <div><h1 className="text-2xl font-bold">發票管理</h1><p><UiText id="copy.be78365332b0974255fe" fallback={"核對原票面、核款與結果；核對不代表重新開票或已配號。"} /></p></div>
    {reviewId !== null ? <><InvoiceReviewPanel key={`${scope.epoch}:${reviewId}`} invoiceId={reviewId} initialWork={initialWork} onChanged={list.reload} onBack={back} onWorkChange={work => { if (work === 'void' || work === 'allowance') setAction(work); else setAction(null); }} legacyContent={{ void: adjustmentForm('void'), allowance: adjustmentForm('allowance') }} legacyDirty={adjustmentDirty} legacyBlocked={busy || unknown} refreshVersion={refreshVersion} allowanceHistory={<RecoverableSection resourceLabel="原折讓紀錄" phase={allowances.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={allowances.hasConfirmedData} failureKind={allowances.failureKind} pending={allowances.pending} onRetryRead={allowances.reload} resetKey={allowances.fullKey}>{allowances.value?.length === 0 && <p>尚無折讓紀錄</p>}{allowances.value?.map(a => <p key={a.id}>{a.allowanceNumber || '折讓號待取得'} · {decimalLabel(a.amount)}</p>)}</RecoverableSection>} />{unknownNotice}{resultMessage && <p role="status">{resultMessage}</p>}</> : action === 'issue' ? <AdminRecordShell title="手動開立發票" summary="依原案件資料核對後開立；商城案件仍從原商城訂單處理。" onBack={back} dirty={issueDirty} blocked={busy || unknown}>
      {unknownNotice}
      <AdminRuleHelp title="手動開票範圍">這是既有受控入口；商城失敗案件須使用原資料核對，不可任意手填商城金額，不修改既有權限或金融守衛。</AdminRuleHelp>
      <div className="grid gap-3 sm:grid-cols-2">{(['orderId', 'amount', 'buyerIdentifier', 'buyerName', 'buyerEmail', 'mainRemark'] as const).map(key => <Label key={key}>{({orderId:'訂單編號',amount:'金額',buyerIdentifier:'統一編號',buyerName:'買受人名稱',buyerEmail:'買受人 Email',mainRemark:'備註'})[key]}<Input aria-label={key} value={issueForm[key]} disabled={busy || unknown} onChange={e => setIssueForm(form => ({ ...form, [key]: e.target.value }))} /></Label>)}</div><p><UiText id="copy.0c61d74a6f8a51961a12" fallback={"原品項：理貨費（不可改為商城票面）"} /></p>
      <AdminActionBar status={resultMessage || undefined}><Button type="button" disabled={busy || unknown || !issueForm.orderId.trim() || !issueForm.amount || !Number.isFinite(Number(issueForm.amount)) || Number(issueForm.amount) <= 0} onClick={() => setConfirmation('issue')}>核對後開立發票</Button></AdminActionBar>
    </AdminRecordShell> : <>
      <div className="sticky top-0 z-10 space-y-3 rounded-lg border bg-background p-3"><div className="flex flex-wrap gap-2"><Button type="button" variant={statusFilter === 'error' ? 'default' : 'outline'} onClick={() => { setStatusFilter('error'); setPage(1); }}>待核對發票</Button><Button type="button" variant={statusFilter === 'all' ? 'default' : 'outline'} onClick={() => { setStatusFilter('all'); setPage(1); }}>搜尋原票／全部紀錄</Button><Button type="button" disabled={unknown || busy} onClick={() => open('issue')}>手動開立發票</Button></div><div className="flex flex-wrap gap-3"><Input className="min-h-11 sm:max-w-md" aria-label="搜尋發票紀錄" placeholder="搜尋發票號碼、訂單編號" value={search} onChange={e => { setSearch(e.target.value.trim()); setPage(1); }} /><label>狀態<select aria-label="發票狀態" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}><option value="all">全部</option><option value="issued">已開立</option><option value="voided">已作廢</option><option value="allowance">已折讓</option><option value="error">結果待核對</option></select></label></div></div>
      <RecoverableSection resourceLabel="發票紀錄" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
        {!list.value?.data.length && <Card><CardContent className="p-8">尚無發票紀錄</CardContent></Card>}
        {list.value?.data.map(inv => <Card key={inv.id} className={inv.status === 'error' ? 'border-red-200' : ''}><CardContent className="p-4 space-y-3"><div className="flex flex-wrap gap-3 justify-between"><div className="min-w-0 break-words"><h3 className="font-semibold">{inv.invoiceNumber || '發票號碼尚未確認'} <Badge variant="outline">{INVOICE_STATUS_MAP[inv.status]?.label || '待核對'}</Badge></h3><p>訂單：{inv.orderNo} · {inv.buyerName || '抬頭未提供'}</p><p>統編：{inv.buyerIdentifier || '未提供'} · 日期 {inv.invoiceDate ? formatDate(inv.invoiceDate) : '未提供'}</p>{inv.status === 'error' && <p><UiText id="copy.60e3e2bd4692d7818142" fallback={"發票結果待核對，勿盲目重試。"} /></p>}</div><div className="flex flex-wrap gap-2 items-center"><strong>{decimalLabel(inv.totalAmount)}</strong><Button type="button" variant="outline" disabled={unknown || busy} onClick={() => selectInvoice(inv.id, inv.totalAmount, 'review')}>核對與處理</Button><Button type="button" variant="ghost" disabled={unknown || busy} onClick={() => selectInvoice(inv.id, inv.totalAmount, 'face')}>查看原票面</Button></div></div></CardContent></Card>)}
      </RecoverableSection><ReadFreshness lastFetchedAt={list.lastFetchedAt} pending={list.pending} failed={!!list.failureKind} /><PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
      <details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">查看發票統計</summary><RecoverableSection resourceLabel="發票統計" phase={stats.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={stats.hasConfirmedData} failureKind={stats.failureKind} pending={stats.pending} onRetryRead={stats.reload} resetKey={stats.fullKey}>{stats.value && <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3"><Card><CardContent className="p-4">已開立 {stats.value.issued}</CardContent></Card><Card><CardContent className="p-4">結果待核對 {stats.value.error}</CardContent></Card><Card><CardContent className="p-4">本月 {stats.value.monthCount} · {decimalLabel(stats.value.monthAmount)}</CardContent></Card><Card><CardContent className="p-4">累計 {decimalLabel(stats.value.totalAmount)}</CardContent></Card></div>}</RecoverableSection></details>
    </>}
  </div>
  <Dialog open={confirmation !== null} onOpenChange={value => { if (!value && !busy && !unknown) setConfirmation(null); }}><DialogContent><DialogHeader><DialogTitle>{confirmation === 'issue' ? '確認開立發票' : confirmation === 'void' ? '確認作廢發票' : '確認開立折讓'}</DialogTitle></DialogHeader><p>本次只處理{targetId ? `原發票紀錄 #${targetId}` : `訂單 ${issueForm.orderId}`}。</p>{confirmation === 'issue' ? <p>買受人：{issueForm.buyerName || '未提供'} · 理貨費 {decimalLabel(issueForm.amount)}</p> : <><p>原因：{confirmation === 'void' ? voidReason : allowanceReason}</p>{confirmation === 'allowance' && <p>折讓合計 {decimalLabel(items.filter(item => item.description.trim() && item.amount > 0).reduce((total, item) => total + item.amount, 0))}</p>}</>}<p>請核對原資料後確認；結果待確認時只查原紀錄，不重送。</p><DialogFooter><Button type="button" variant="outline" disabled={busy || unknown} onClick={() => setConfirmation(null)}>返回本次表單</Button><Button type="button" busy={busy} disabled={unknown || (action === 'issue' ? !issueForm.orderId || !issueForm.amount : !reason.trim())} onClick={() => void submitLegacy()}>確認{confirmation === 'issue' ? '開立' : confirmation === 'void' ? '作廢' : '開立折讓'}</Button></DialogFooter></DialogContent></Dialog>
  </AdminDashboardLayout>;
}
