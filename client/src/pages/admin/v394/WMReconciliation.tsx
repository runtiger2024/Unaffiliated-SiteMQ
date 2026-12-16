import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import { useRef, useState, useSyncExternalStore } from "react";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { RecoverableSection } from "@/components/RecoverableSection";
import { ReadFreshness } from "@/components/OperationFeedback";
import { failureKind } from "@/lib/operationFeedback";
import { getWebSession, subscribeWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { AdminActionBar, AdminRecordShell, AdminRuleHelp, AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import { reconciliationQuerySchema, type ReconciliationQuery } from "@shared/adminReconciliation";
import { useWMRead } from "../../mall/useWMRead";
import { dateTime, money } from "./helpers";

const safeMoney = (value: string | null) => {
  try { return value === null ? "待核對" : money(value); }
  catch { return "金額未知"; }
};
const paymentStatusLabel = (value: string | null) => value === "APPROVED" || value === "paid" ? "已核款" : value === "REVIEWING" ? "待核款" : "請查看付款紀錄";

export function ReconciliationContent() {
  const { user } = useAuth();
  const scope = getWebSession();
  const client = trpc.useUtils().client;
  const permissions = trpc.adminRoles.myPermissions.useQuery(undefined, { retry: false });
  const grants = permissions.data ?? [];
  const full = user?.role === "admin" || grants.includes("super_admin");
  const canMall = !permissions.error && !permissions.isLoading && (full || grants.includes("mall_orders"));
  const canShip = canMall && (full || grants.includes("shipments"));
  const canCosts = canMall && (grants.includes("mall_costs") || grants.includes("super_admin"));
  const [draft, setDraft] = useState<Record<string, string>>({ scope: "MALL" });
  const [filter, setFilter] = useState<ReconciliationQuery>({ scope: "MALL", page: 1, limit: 20 });
  const [formError, setFormError] = useState("");
  const [selected, setSelected] = useState<{ entityType: "MALL" | "SHIPMENT"; entityId: number } | null>(null);
  const [detailSection, setDetailSection] = useState("summary");
  const [costOpen, setCostOpen] = useState(false);
  const [includeCosts, setIncludeCosts] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const exportLock = useRef(false);
  const [exportError, setExportError] = useState("");
  const query = useWMRead(JSON.stringify(["reconciliation", filter]), () => client.admin.reconciliation.list.query(filter), canMall);
  const detail = useWMRead(JSON.stringify(["reconciliation-detail", selected]), () => client.admin.reconciliation.detail.query(selected!), canMall && selected !== null);
  const costs = useWMRead(JSON.stringify(["reconciliation-costs", selected?.entityId]), () => client.admin.reconciliation.costs.query({ orderId: selected!.entityId }), canCosts && costOpen && selected?.entityType === "MALL");

  const closeDetail = () => { setSelected(null); setCostOpen(false); setDetailSection("summary"); };
  const changeScope = (next: "MALL" | "SHIPMENT") => {
    if (next === draft.scope || (next === "SHIPMENT" && !canShip)) return;
    setDraft({ scope: next });
    setFilter({ scope: next, page: 1, limit: 20 });
    closeDetail();
    setIncludeCosts(false);
    setFormError("");
    setExportError("");
  };
  const download = async () => {
    if (exportLock.current || !canMall || !isCurrentWebSession(scope)) return;
    exportLock.current = true;
    setExportBusy(true);
    setExportError("");
    try {
      const result = await client.admin.reconciliation.export.query({ filter, includeCosts: includeCosts && canCosts });
      if (!isCurrentWebSession(scope)) return;
      if (!("base64" in result) || typeof result.base64 !== "string" || !result.filename || !Number.isSafeInteger(result.count) || result.count! > 5000) throw new Error("匯出未確認");
      const bytes = Uint8Array.from(atob(result.base64), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "text/csv;charset=utf-8" }));
      try {
        if (!isCurrentWebSession(scope)) return;
        const a = document.createElement("a"); a.href = url; a.download = result.filename; a.click();
      } finally { URL.revokeObjectURL(url); }
    } catch {
      if (isCurrentWebSession(scope)) setExportError("匯出未完成，請確認權限或縮小篩選範圍（最多5000筆），再重試。");
    } finally {
      exportLock.current = false;
      if (isCurrentWebSession(scope)) setExportBusy(false);
    }
  };
  const inputField = ([key, label]: readonly [string, string]) => <label key={key} className="min-w-0 space-y-1">
    <span className="block">{label}</span>
    <input className="min-h-11 min-w-0 max-w-full w-full rounded border bg-background px-3" aria-label={label} maxLength={100} type={key.endsWith("Date") ? "date" : "text"} value={draft[key] ?? ""} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} />
  </label>;

  if (permissions.isLoading) return <p role="status">確認既有讀取權限…</p>;
  if (!canMall) return <RecoverableSection phase="initial" hasConfirmedData={false} failureKind={permissions.error ? failureKind(permissions.error) : "forbidden"} onRetryRead={() => permissions.refetch()}><span /></RecoverableSection>;
  return <div className="min-w-0 space-y-4">
    <h1 className="text-2xl font-bold">唯讀對帳</h1>
    <section hidden={selected !== null} inert={selected !== null ? true : undefined} className="min-w-0 space-y-4" aria-label="對帳搜尋與清單">
      <nav className="flex flex-wrap gap-2" aria-label="業務範圍">
        <Button type="button" variant={draft.scope === "MALL" ? "default" : "outline"} className="min-h-11" aria-pressed={draft.scope === "MALL"} onClick={() => changeScope("MALL")}>商城</Button>
        {canShip && <Button type="button" variant={draft.scope === "SHIPMENT" ? "default" : "outline"} className="min-h-11" aria-pressed={draft.scope === "SHIPMENT"} onClick={() => changeScope("SHIPMENT")}>物流</Button>}
      </nav>
      <AdminRuleHelp title="對帳資料與匯出說明">
        <p><UiText id="copy.2cfb689a743bc5d7eb07" fallback={"僅查詢保存的交易資料，不核款、調價、履約、收貨、退款或開票。共用集運費只列在集運，不分攤至商城訂單。"} /></p>
        <p>日期依台灣時間查詢。匯出依已套用的完整篩選條件，最多 5000 筆，不只目前這一頁；編輯條件後請先套用篩選。</p>
      </AdminRuleHelp>
      <form className="space-y-3" onSubmit={e => {
        e.preventDefault();
        try {
          const data: Record<string, unknown> = { scope: draft.scope, page: 1, limit: 20 };
          for (const [key, value] of Object.entries(draft)) {
            if (key !== "scope" && value.trim()) data[key] = key === "paymentId" ? Number(value) : value.trim();
          }
          const parsed = reconciliationQuerySchema.parse(data);
          setFilter(parsed); closeDetail(); setFormError("");
        } catch { setFormError("請確認付款種類、日期起迄與查詢欄位。"); }
      }}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {([["orderNo", "訂單／集運編號"], ["productName", "成交品名"], ["skuCode", "成交 SKU"], ["startDate", "成立起日"], ["endDate", "成立迄日"]] as const).map(inputField)}
          <label className="min-w-0 space-y-1"><span className="block">核款狀態</span><select className="min-h-11 w-full rounded border bg-background px-3" aria-label="核款狀態" value={draft.paymentStatus ?? ""} onChange={e => setDraft(d => ({ ...d, paymentStatus: e.target.value }))}>
            <option value="">全部</option>{(draft.scope === "MALL" ? [["PENDING", "待轉帳"], ["REVIEWING", "待核款"], ["APPROVED", "已核款"], ["REJECTED", "已退回"]] : [["pending", "待付款"], ["paid", "已付款"], ["failed", "未完成"]]).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select></label>
        </div>
        <details className="rounded border p-3">
          <summary className="min-h-11 cursor-pointer font-medium">其他查詢條件</summary>
          <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {([["paymentId", "付款識別 ID"], ["merchantTradeNo", "物流交易識別"], ["trackingNumber", "物流編號"]] as const).filter(([key]) => !(draft.scope === "MALL" && key === "merchantTradeNo")).map(inputField)}
            <label className="min-w-0 space-y-1"><span className="block">付款業務種類</span><select className="min-h-11 w-full rounded border bg-background px-3" aria-label="付款業務種類" value={draft.paymentBusiness ?? ""} onChange={e => setDraft(d => ({ ...d, paymentBusiness: e.target.value }))}><option value="">未選擇</option><option value={draft.scope}>{draft.scope === "MALL" ? "商城付款" : "物流付款"}</option></select></label>
            {(full || grants.includes("invoices")) && <label className="min-w-0 space-y-1"><span className="block">發票狀態</span><select className="min-h-11 w-full rounded border bg-background px-3" aria-label="發票狀態" value={draft.invoiceStatus ?? ""} onChange={e => setDraft(d => ({ ...d, invoiceStatus: e.target.value }))}><option value="">全部</option>{(draft.scope === "MALL" ? [["NONE", "未開立"], ["ISSUING", "處理中"], ["ISSUED", "已開立"], ["ERROR", "待核對"]] : [["NONE", "未開立"], ["issued", "已開立"], ["error", "待核對"]]).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">依付款識別或物流交易識別查詢時，請同時選擇付款業務種類。</p>
        </details>
        <AdminActionBar status={formError ? <span role="alert">{formError}</span> : undefined}>
          <Button type="submit" className="min-h-11 whitespace-normal">套用篩選並查詢</Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { setDraft({ scope: "MALL" }); setFilter({ scope: "MALL", page: 1, limit: 20 }); closeDetail(); setFormError(""); }}>清除條件</Button>
        </AdminActionBar>
      </form>
      <div className="flex flex-wrap items-center gap-3 rounded border p-3">
        <p>目前清單與匯出：{filter.scope === "MALL" ? "商城" : "物流"}，依已套用條件</p>
        {canCosts && filter.scope === "MALL" && <label className="flex min-h-11 min-w-0 max-w-full items-center gap-2"><input type="checkbox" checked={includeCosts} onChange={e => setIncludeCosts(e.target.checked)} /><UiText id="copy.c5fd206293094d7410d1" fallback={"明確包含目前 SKU 參考成本（不是成交實支）"} /></label>}
        <Button type="button" variant="outline" className="h-auto min-h-11 min-w-0 max-w-full whitespace-normal" disabled={exportBusy || query.pending} onClick={() => void download()}><UiText id="copy.e133b535076a9cd6106c" fallback={"匯出完整篩選 CSV（最多5000筆）"} /></Button>
        {exportBusy && <p role="status">正在匯出目前篩選結果…</p>}
      </div>
      {exportError && <p role="alert">{exportError}</p>}
      <ReadFreshness lastFetchedAt={query.lastFetchedAt} pending={query.pending} failed={!!query.error} />
      <RecoverableSection phase={query.data ? "refresh" : "initial"} hasConfirmedData={!!query.data} failureKind={query.error ? failureKind(query.error) : null} pending={query.pending} onRetryRead={() => query.reload()} resetKey={query.key}>
        {query.data && "items" in query.data && <>
          <p>共 {query.data.total} 筆</p>
          {query.data.items?.map(row => <article key={`${row.entityType}-${row.entityId}`} className="space-y-2 break-words rounded border p-4">
            <h2 className="font-semibold">{row.number || "單號未提供"}</h2>
            <p>成立：{dateTime(row.createdAt)}</p>
            <p>本單應付：{safeMoney(row.payableAmount)}</p>
            <p>金額：{row.amountStatus === "KNOWN" ? "已保存金額" : "待核對"}・核款狀態：{paymentStatusLabel(row.paymentStatus)}</p>
            {row.relatedShipmentNumbers && <p>關聯集運：{row.relatedShipmentNumbers.join("／") || "關聯未確認"}；本單分攤物流費未知</p>}
            <Button type="button" variant="outline" className="min-h-11" onClick={() => { setSelected({ entityType: row.entityType, entityId: row.entityId }); setCostOpen(false); setDetailSection("summary"); }}>查看唯讀明細</Button>
          </article>)}
          {!query.data.items?.length && <p>沒有符合篩選的資料。</p>}
          <AdminActionBar>
            <Button type="button" variant="outline" className="min-h-11" disabled={query.pending || (filter.page ?? 1) <= 1} onClick={() => setFilter(f => ({ ...f, page: (f.page ?? 1) - 1 }))}>上一頁</Button>
            <span>第 {filter.page ?? 1} 頁</span>
            <Button type="button" variant="outline" className="min-h-11" disabled={query.pending || !query.data.hasMore} onClick={() => setFilter(f => ({ ...f, page: (f.page ?? 1) + 1 }))}>下一頁</Button>
          </AdminActionBar>
        </>}
      </RecoverableSection>
    </section>
    {selected && <AdminRecordShell title="唯讀對帳明細" onBack={closeDetail} backLabel="返回對帳清單" summary={<>
      <p>{selected.entityType === "MALL" ? "商城訂單" : "物流集運單"}・{detail.data?.number ?? "單號讀取中"}・本單應付 {detail.data ? safeMoney(detail.data.payableAmount) : "待核對"}</p>
      <p>僅查閱原交易資料；返回保留搜尋條件與第 {filter.page ?? 1} 頁。</p>
    </>}>
      <ReadFreshness lastFetchedAt={detail.lastFetchedAt} pending={detail.pending} failed={!!detail.error} />
      <RecoverableSection phase={detail.data ? "refresh" : "initial"} hasConfirmedData={!!detail.data} failureKind={detail.error ? failureKind(detail.error) : null} pending={detail.pending} onRetryRead={() => detail.reload()} resetKey={detail.key}>
        {detail.data && <AdminWorkSections label="選擇對帳明細" active={detailSection} onSelect={next => { setDetailSection(next); if (next === "costs") setCostOpen(true); }} sections={[
          { id: "summary", label: "對帳摘要", content: <div className="space-y-3 break-words">
            <p>單號：{detail.data.number ?? "未提供單號"}</p>
            <p>成立：{dateTime(detail.data.createdAt)}</p>
            <p>本單應付：{safeMoney(detail.data.payableAmount)}・金額：{detail.data.amountStatus === "KNOWN" ? "已保存金額" : "待核對"}</p>
            <p>核款狀態：{paymentStatusLabel(detail.data.paymentStatus)}</p>
            {(full || grants.includes("invoices")) && <p>發票狀態：{detail.data.invoiceStatus ?? "未知"}</p>}
            {detail.data.relatedShipmentNumbers && <p>關聯集運：{detail.data.relatedShipmentNumbers.join("／") || "關聯未確認"}；本單分攤物流費未知</p>}
            <p><UiText id="copy.c1edc9ae0f16e8f050fd" fallback={"實際金流成本、人工成本及商城分攤物流費：未知"} /></p>
          </div> },
          { id: "items", label: "成交明細", content: <div className="space-y-3 break-words">
            {detail.data.items.map(item => <article key={item.id} className="space-y-2 rounded border p-3"><p>{item.productName ?? "品名未知"}／{item.skuCode ?? "規格未知"}</p><p>{item.quantity} 件・成交小計 {safeMoney(item.lineTotal)}</p></article>)}
            {!detail.data.items.length && <p>{selected.entityType === "SHIPMENT" ? "此物流集運單未提供成交商品明細；不推算商城分攤費用。" : "未提供成交商品明細。"}</p>}
          </div> },
          { id: "payments", label: "付款紀錄", content: <div className="space-y-3 break-words">
            {detail.data.payments.map(payment => <article key={payment.id} className="space-y-2 rounded border p-3"><p>付款識別 {selected.entityType}:{payment.id}・{formatMoney(payment.amount)}・{"purpose" in payment ? payment.purpose : "物流付款"}・{payment.status === "APPROVED" || payment.status === "paid" ? "已核款" : "待確認／請核對"}</p></article>)}
            {!detail.data.payments.length && <p>目前未提供可查閱的付款紀錄，不代表未付款或金額為零。</p>}
          </div> },
          ...(canCosts && selected.entityType === "MALL" ? [{ id: "costs", label: "商品規格參考成本", content: <div className="space-y-3">
            <h3><UiText id="copy.8cb2fcc32d9b6b3e49cb" fallback={"目前 SKU 參考成本，非成交實際成本"} /></h3>
            <p><UiText id="copy.2db26fe10e638e45f0f1" fallback={"採購實支、人工及實際承運成本未知；不提供毛利或假成本合計。"} /></p>
            {!costOpen && <Button type="button" variant="outline" className="min-h-11 whitespace-normal" onClick={() => setCostOpen(true)}><UiText id="copy.fa58cd88ec1a53208886" fallback={"查看目前 SKU 參考成本"} /></Button>}
            {costOpen && <><ReadFreshness lastFetchedAt={costs.lastFetchedAt} pending={costs.pending} failed={!!costs.error} /><RecoverableSection phase={costs.data ? "refresh" : "initial"} hasConfirmedData={!!costs.data} failureKind={costs.error ? failureKind(costs.error) : null} pending={costs.pending} onRetryRead={() => costs.reload()} resetKey={costs.key}>
              {costs.data?.map(row => <article key={row.itemId} className="space-y-2 break-words rounded border p-3"><p>品項 {row.itemId}・商品成本 CNY {formatMoney(row.productCostCny)}／中國運費 CNY {formatMoney(row.chinaFreightCny)}／加固 CNY {formatMoney(row.reinforcementCny)}／台灣運費 TWD {formatMoney(row.taiwanFreightTwd)}</p><p>匯率 {row.exchangeRate ?? "未知"}・來源 {row.rateSource ?? "未知"}・日期 {dateTime(row.rateAsOf)}・資料更新 {dateTime(row.updatedAt)}</p></article>)}
              {costs.data && !costs.data.length && <p>未提供商品規格參考成本資料，不代表實支為零。</p>}
            </RecoverableSection></>}
          </div> }] : []),
        ]} />}
      </RecoverableSection>
    </AdminRecordShell>}
  </div>;
}

export default function ReconciliationPage() {
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return <AdminDashboardLayout><ReconciliationContent key={scope.epoch} /></AdminDashboardLayout>;
}
