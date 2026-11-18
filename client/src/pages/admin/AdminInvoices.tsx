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
import { InvoiceReviewPanel } from './v402WF/InvoiceReviewPanel';
import { decimalLabel, invoiceResultMessage, safeOperationError } from './v402WF/financeState';
import { useFinancialRead } from './v402WF/useFinancialRead';
import { getWebSession, isCurrentWebSession, registerWebSessionCleaner } from '@/lib/v402W0/session';

interface AllowanceItem { description: string; quantity: number; unitPrice: number; amount: number }
const emptyForm = () => ({ orderId: '', buyerIdentifier: '', buyerName: '', buyerEmail: '', amount: '', mainRemark: '' });
export default function AdminInvoices() {
  const client = trpc.useUtils().client;
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const list = useFinancialRead(`invoices:${page}:20:${statusFilter}:${search}`, () => client.admin.invoices.list.query({ page, limit: 20, status: statusFilter === 'all' ? undefined : statusFilter, search: search || undefined }));
  const stats = useFinancialRead('invoice-stats', () => client.admin.invoices.stats.query());
  const allowances = useFinancialRead(`invoice-allowances:${expandedId}`, () => client.admin.invoices.allowances.query({ invoiceId: expandedId! }), expandedId !== null);
  const [action, setAction] = useState<'issue' | 'void' | 'allowance' | null>(null);
  const [targetId, setTargetId] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [issueForm, setIssueForm] = useState(emptyForm);
  const [items, setItems] = useState<AllowanceItem[]>([{ description: '折讓', quantity: 1, unitPrice: 0, amount: 0 }]);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const lock = useRef(false);
  const alive = useRef(true);
  const scope = list.scope;
  useEffect(() => {
    alive.current = true;
    const clear = () => { lock.current = false; setUnknown(false); setBusy(false); setAction(null); setTargetId(null); setReason(''); setIssueForm(emptyForm()); setItems([]); setReviewId(null); setExpandedId(null); };
    const unregister = registerWebSessionCleaner(clear);
    return () => { alive.current = false; unregister(); };
  }, [scope.epoch]);
  const current = () => alive.current && isCurrentWebSession(scope);
  const open = (next: 'issue' | 'void' | 'allowance', id?: number, total?: string) => {
    if (!current() || unknown || lock.current) return;
    setAction(next); setTargetId(id ?? null); setReason('');
    if (next === 'allowance') { const amount = Number(total); setItems([{ description: '折讓', quantity: 1, unitPrice: Number.isFinite(amount) ? amount : 0, amount: Number.isFinite(amount) ? amount : 0 }]); }
  };
  const submitLegacy = async () => {
    if (!current() || lock.current || unknown || !action) return;
    if (action !== 'issue' && !reason.trim()) return;
    const amt = Number(issueForm.amount);
    if (action === 'issue' && (!issueForm.orderId.trim() || !Number.isFinite(amt) || amt <= 0)) return;
    lock.current = true; setBusy(true);
    try {
      if (action === 'issue') {
        const result = await client.admin.invoices.issue.mutate({ orderId: issueForm.orderId.trim(), buyerIdentifier: issueForm.buyerIdentifier, buyerName: issueForm.buyerName, buyerEmail: issueForm.buyerEmail, mainRemark: issueForm.mainRemark, items: [{ description: '理貨費', quantity: 1, unitPrice: amt, amount: amt }] });
        if (!current()) return;
        const evidence = invoiceResultMessage(result);
        if (!evidence.confirmed) { setUnknown(true); toast.info(evidence.message); return; }
        toast.success(evidence.message);
      } else if (action === 'void' && targetId) {
        const result = await client.admin.invoices.void.mutate({ id: targetId, reason: reason.trim() });
        if (!current()) return;
        if (result.success !== true) { setUnknown(true); toast.info('作廢結果仍待核對，勿重複操作。'); return; }
        toast.success('發票已作廢');
      } else if (action === 'allowance' && targetId) {
        const result = await client.admin.invoices.allowance.mutate({ invoiceId: targetId, items: items.filter(item => item.description.trim() && item.amount > 0), reason: reason.trim() });
        if (!current()) return;
        if (result.success !== true || !result.allowanceNumber) { setUnknown(true); toast.info('折讓結果仍待核對，勿重複操作。'); return; }
        toast.success(`折讓已開立：${result.allowanceNumber}`);
      } else return;
      if (current()) { setAction(null); setReason(''); setIssueForm(emptyForm()); await list.reload(); await stats.reload(); await allowances.reload(); }
    } catch (error) { if (current()) { setUnknown(true); toast.error(safeOperationError(error)); } }
    finally { if (current()) { lock.current = false; setBusy(false); } }
  };
  return <AdminDashboardLayout><div className="space-y-6">
    <div className="flex flex-wrap gap-3 justify-between"><div><h1 className="text-2xl font-bold">發票管理</h1><p>核對原票面、核款與結果；核對不代表重新開票或已配號。</p></div><Button disabled={unknown || busy} onClick={() => open('issue')}>手動開立發票</Button></div>
    <RecoverableSection resourceLabel="發票統計" phase={stats.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={stats.hasConfirmedData} failureKind={stats.failureKind} pending={stats.pending} onRetryRead={stats.reload} resetKey={stats.fullKey}>{stats.value && <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Card><CardContent className="p-4">已開立 {stats.value.issued}</CardContent></Card><Card><CardContent className="p-4">結果待核對 {stats.value.error}</CardContent></Card><Card><CardContent className="p-4">本月 {stats.value.monthCount} · {decimalLabel(stats.value.monthAmount)}</CardContent></Card><Card><CardContent className="p-4">累計 {decimalLabel(stats.value.totalAmount)}</CardContent></Card></div>}</RecoverableSection>
    {unknown && <div role="alert" className="rounded border p-3">原作業結果尚未確認，保留本次表單並鎖定重送。請先核對原發票紀錄；查無不代表未送出。<Button variant="outline" onClick={() => void list.reload()}>更新原發票紀錄</Button></div>}
    <div className="flex flex-wrap gap-3"><Input aria-label="搜尋發票紀錄" placeholder="搜尋發票號碼、訂單編號" value={search} onChange={e => { setSearch(e.target.value.trim()); setPage(1); }} /><label>狀態<select aria-label="發票狀態" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}><option value="all">全部</option><option value="issued">已開立</option><option value="voided">已作廢</option><option value="allowance">已折讓</option><option value="error">結果待核對</option></select></label></div>
    <RecoverableSection resourceLabel="發票紀錄" phase={list.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={list.hasConfirmedData} failureKind={list.failureKind} pending={list.pending} onRetryRead={list.reload} resetKey={list.fullKey}>
      {!list.value?.data.length && <Card><CardContent className="p-8">尚無發票紀錄</CardContent></Card>}
      {list.value?.data.map(inv => <Card key={inv.id} className={inv.status === 'error' ? 'border-red-200' : ''}><CardContent className="p-4 space-y-3"><div className="flex flex-wrap gap-3 justify-between"><div><h3 className="font-semibold">{inv.invoiceNumber || '發票號碼尚未確認'} <Badge variant="outline">{INVOICE_STATUS_MAP[inv.status]?.label || '待核對'}</Badge></h3><p>訂單：{inv.orderNo} · {inv.buyerName || '抬頭未提供'}</p><p>統編：{inv.buyerIdentifier || '未提供'} · 日期 {inv.invoiceDate ? formatDate(inv.invoiceDate) : '未提供'}</p>{inv.status === 'error' && <p>發票結果待核對，勿盲目重試。</p>}</div><div className="flex flex-wrap gap-2 items-center"><strong>{decimalLabel(inv.totalAmount)}</strong><Button variant="outline" onClick={() => setReviewId(inv.id)}>核對與處理</Button><Button variant="ghost" onClick={() => setExpandedId(expandedId === inv.id ? null : inv.id)}>查看明細</Button>{inv.status === 'issued' && <><Button variant="outline" disabled={unknown || busy} onClick={() => open('void', inv.id)}>作廢</Button><Button variant="outline" disabled={unknown || busy} onClick={() => open('allowance', inv.id, inv.totalAmount)}>折讓</Button></>}</div></div>
        {expandedId === inv.id && <div className="border-t pt-3 space-y-2"><p>稅額：{decimalLabel(inv.taxAmount)} · 未稅：{decimalLabel(inv.salesAmount)}</p><p>原 Email：{inv.buyerEmail || '未提供'}</p>{inv.items.map((item, index) => <p key={index}>{item.description || '未提供'} × {item.quantity ?? '未提供'} · {decimalLabel(item.amount)}</p>)}<RecoverableSection resourceLabel="原折讓紀錄" phase={allowances.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={allowances.hasConfirmedData} failureKind={allowances.failureKind} pending={allowances.pending} onRetryRead={allowances.reload} resetKey={allowances.fullKey}>{allowances.value?.map(a => <p key={a.id}>{a.allowanceNumber || '折讓號待取得'} · {decimalLabel(a.amount)}</p>)}</RecoverableSection></div>}
      </CardContent></Card>)}
    </RecoverableSection><ReadFreshness lastFetchedAt={list.lastFetchedAt} pending={list.pending} failed={!!list.failureKind} /><PaginationBar page={page} total={list.value?.total ?? 0} limit={20} onPageChange={setPage} />
  </div>
  <Dialog open={reviewId !== null} onOpenChange={value => { if (!value) setReviewId(null); }}><DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>發票核對與處理</DialogTitle></DialogHeader>{reviewId !== null && <InvoiceReviewPanel key={`${scope.epoch}:${reviewId}`} invoiceId={reviewId} onChanged={list.reload} />}</DialogContent></Dialog>
  <Dialog open={action !== null} onOpenChange={value => { if (!value && !busy) setAction(null); }}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{action === 'issue' ? '既有手動開立發票' : action === 'void' ? '作廢發票' : '開立折讓'}</DialogTitle></DialogHeader>
    <p>這是既有受控入口；商城失敗案件須使用原資料核對，不可任意手填商城金額，不修改既有權限或金融守衛。</p>
    {action === 'issue' ? <div className="space-y-3">{(['orderId', 'amount', 'buyerIdentifier', 'buyerName', 'buyerEmail', 'mainRemark'] as const).map(key => <Label key={key}>{({orderId:'訂單編號',amount:'金額',buyerIdentifier:'統一編號',buyerName:'買受人名稱',buyerEmail:'買受人 Email',mainRemark:'備註'})[key]}<Input aria-label={key} value={issueForm[key]} disabled={busy || unknown} onChange={e => setIssueForm(form => ({ ...form, [key]: e.target.value }))} /></Label>)}<p>原品項：理貨費（不可改為商城票面）</p></div> : <><Textarea aria-label="發票作業原因" placeholder="請填寫原因" maxLength={1000} value={reason} disabled={busy || unknown} onChange={e => setReason(e.target.value)} />{action === 'allowance' && <div className="space-y-2">{items.map((item, index) => <div key={index} className="flex flex-wrap gap-2"><Input aria-label={`折讓品名${index}`} value={item.description} onChange={e => setItems(rows => rows.map((r, i) => i === index ? { ...r, description: e.target.value } : r))} />{(['quantity', 'unitPrice', 'amount'] as const).map(key => <Input key={key} type="number" aria-label={`折讓${key}${index}`} value={item[key]} onChange={e => setItems(rows => rows.map((r, i) => i === index ? { ...r, [key]: Number(e.target.value) } : r))} />)}<Button variant="ghost" onClick={() => setItems(rows => rows.filter((_, i) => i !== index))}>移除品項</Button></div>)}<Button variant="outline" disabled={busy || unknown} onClick={() => setItems(rows => [...rows, { description: '', quantity: 1, unitPrice: 0, amount: 0 }])}>新增品項</Button></div>}</>}
    <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setAction(null)}>取消</Button><Button busy={busy} disabled={unknown || (action === 'issue' ? !issueForm.orderId || !issueForm.amount : !reason.trim())} onClick={() => void submitLegacy()}>確認{action === 'issue' ? '開立' : action === 'void' ? '作廢' : '開立折讓'}</Button></DialogFooter>
  </DialogContent></Dialog>
  </AdminDashboardLayout>;
}
