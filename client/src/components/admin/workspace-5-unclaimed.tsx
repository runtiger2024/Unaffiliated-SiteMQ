import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PackagePhotoGroups } from "@/components/PackagePhoto";
import { AdminRecordShell, AdminRuleHelp, AdminWorkSections } from "./AdminWorkspaces";
import { ClaimActionPanel } from "@/pages/admin/v402WA/ClaimActionPanel";
import { ClaimHistoryPanel } from "@/pages/admin/v402WA/ClaimHistoryPanel";
import { ensureHttps, getSafeHttpUrl } from "@/lib/utils";
import { reliableTime, useWARead } from "@/pages/admin/v402WA/core";
import { RecoverableSection } from "@/components/RecoverableSection";
import { trpc } from "@/lib/trpc";

export type UnclaimedQueue = "unclaimed" | "review" | "pending_info" | "notification_failed" | "notification_unnotified";
export const UNCLAIMED_QUEUES: readonly { id: UnclaimedQueue; label: string }[] = [
  { id: "unclaimed", label: "無人認領包裹" },
  { id: "review", label: "待審核認領" },
  { id: "pending_info", label: "待補充資料" },
  { id: "notification_failed", label: "LINE 待處理" },
  { id: "notification_unnotified", label: "通知結果待確認" },
];
export function unclaimedQueueInput(queue: UnclaimedQueue, search: string, warehouseId: string, page: number) {
  return { page, limit: 30, stage: queue === "review" ? "pending_review" as const : queue, search: search.trim() || undefined, warehouseId: warehouseId ? Number(warehouseId) : undefined };
}
export function claimStatusLabel(status: string | null | undefined) {
  const labels: Record<string, string> = { UNCLAIMED: "無人認領", PENDING_INFO: "等待客戶補充", PENDING_REVIEW: "待審核計費", IN_WAREHOUSE: "已入庫" };
  return status ? labels[status] ?? status : "待確認";
}
export type UnclaimedRecord = { id: number; trackingNumber?: string; productName?: string; quantity?: number; weight?: string | number | null; modelNumber?: string; spec?: string; productUrl?: string; note?: string; memberNo?: string; userName?: string; warehouseName?: string; warehouseId?: number | null; status?: string; claimRequestedAt?: unknown; claimInfoSubmittedAt?: unknown; createdAt?: unknown; claimPublicRejectReason?: string; billingCategory?: string; productImages?: unknown; warehouseImages?: unknown };
export type UnclaimedWork = "data" | "member" | "billing" | "result";
export type OpenUnclaimedRecord = { record: UnclaimedRecord; initial: UnclaimedWork; selection: number };
export function retainUnclaimedRecord(records: OpenUnclaimedRecord[], record: UnclaimedRecord, initial: UnclaimedWork): OpenUnclaimedRecord[] {
  const existing = records.find(item => item.record.id === record.id);
  return existing ? records.map(item => item.record.id === record.id ? { ...item, initial, selection: item.selection + 1 } : item) : [...records, { record, initial, selection: 1 }];
}

/** The page keeps each opened record mounted until the existing session epoch changes. */
export function UnclaimedRecordWorkspace({ record: selectedRecord, initial = "data", selection = 1, onBack, onCompleted, canStartAction = true, billingLabel }: {
  record: UnclaimedRecord;
  initial?: UnclaimedWork;
  selection?: number;
  onBack: () => void;
  onCompleted: () => void | Promise<void>;
  canStartAction?: boolean;
  billingLabel: (key: string | null | undefined) => string;
}) {
  const utils = trpc.useUtils();
  const snapshot = useWARead(`unclaimed-record:${selectedRecord.id}`, () => utils.admin.packages.getById.fetch({ id: selectedRecord.id }, { staleTime: 0, retry: false }));
  const record = { ...selectedRecord, ...(snapshot.value?.id === selectedRecord.id ? snapshot.value : {}) } as UnclaimedRecord;
  const [active, setActive] = useState<UnclaimedWork>(initial);
  const [started, setStarted] = useState({ assign: initial === "member", review: initial === "billing" });
  const [dirty, setDirty] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const url = getSafeHttpUrl(record.productUrl);
  useEffect(() => {
    setActive(initial);
    if (initial === "member" || initial === "billing") setStarted(value => ({ ...value, [initial === "member" ? "assign" : "review"]: true }));
  }, [initial, selection]);
  const completed = async () => { setDirty(false); await snapshot.reload(); setHistoryRevision(value => value + 1); await onCompleted(); };
  const memberSummary = <div className="rounded-lg border p-4 space-y-2">
    <p>會員編號：{record.memberNo || "未提供"} · 姓名：{record.userName || "未提供"}</p>
    <p>原倉：{record.warehouseName || record.warehouseId || "未提供"}</p>
    <p>歸戶與計費審核分開確認；實際操作以最新案件、會員與原倉核對結果為準。</p>
  </div>;
  return <AdminRecordShell title="認領案件" dirty={dirty} onBack={onBack} summary={<>
    <p>物流編號：{record.trackingNumber || "未提供"} · 商品：{record.productName || "未知商品"}</p>
    <p>會員編號：{record.memberNo || "未提供"} · 姓名：{record.userName || "未提供"} · 原倉：{record.warehouseName || record.warehouseId || "未提供"}</p>
    <p>{snapshot.hasConfirmedData ? "最近讀取狀態" : "清單狀態"}：{claimStatusLabel(record.status)}；處理結果請至「結果與歷史」核對。</p>
  </>}>
    <RecoverableSection phase={snapshot.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={snapshot.hasConfirmedData} pending={snapshot.pending} failureKind={snapshot.failureKind} onRetryRead={snapshot.reload} resourceLabel="認領案件資料"><span /></RecoverableSection>
    <AdminWorkSections active={active} onSelect={id => setActive(id as UnclaimedWork)} label="選擇認領案件工作" sections={[
      { id: "data", label: "認領資料", content: <div className="space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-2"><p>數量：{record.quantity ?? "未提供"}</p><p>重量：{record.weight ? `${record.weight} kg` : "未提供"}</p><p>型號：{record.modelNumber || "未提供"}</p><p>規格：{record.spec || "未提供"}</p></div>
        <p>客戶建議計費類型：{billingLabel(record.billingCategory)}</p>
        {url && <a href={ensureHttps(url)} target="_blank" rel="noopener noreferrer" className="text-primary underline">查看商品連結</a>}
        <p>備註：{record.note || "未提供"}</p>
        <p>建檔時間：{reliableTime(record.createdAt)}</p><p>提出認領：{reliableTime(record.claimRequestedAt)} · 最近補件：{reliableTime(record.claimInfoSubmittedAt)}</p>
        {record.claimPublicRejectReason && <p>補件原因：{record.claimPublicRejectReason}</p>}
        <PackagePhotoGroups item={record} />
      </div> },
      { id: "member", label: "核對會員與原倉", content: <>
        {memberSummary}
        {started.assign ? <div className="[&_fieldset>button]:sticky [&_fieldset>button]:bottom-3 [&_fieldset>button]:z-10 [&_fieldset>button]:min-h-11 [&_fieldset>button]:shadow-md [&_h3~button:first-of-type]:sticky [&_h3~button:first-of-type]:bottom-3 [&_h3~button:first-of-type]:z-10" onChangeCapture={() => setDirty(true)}>
          <ClaimActionPanel packageId={record.id} mode="assign" onCompleted={completed} />
        </div> : record.status === "UNCLAIMED" ? <Button type="button" disabled={!canStartAction} onClick={() => setStarted(value => ({ ...value, assign: true }))}>開始核對歸戶會員</Button> : <p>已有認領會員；此處僅供核對，不重新指派。最新作業資格仍依原認領流程判定。</p>}
      </> },
      { id: "billing", label: "計費審核", content: <>
        {started.review ? <div className="[&_fieldset>button]:sticky [&_fieldset>button]:bottom-3 [&_fieldset>button]:z-10 [&_fieldset>button]:min-h-11 [&_fieldset>button]:shadow-md [&_h3~button:first-of-type]:sticky [&_h3~button:first-of-type]:bottom-3 [&_h3~button:first-of-type]:z-10" onChangeCapture={() => setDirty(true)}>
          <ClaimActionPanel packageId={record.id} mode="review" onCompleted={completed} />
        </div> : record.status === "PENDING_REVIEW" ? <Button type="button" disabled={!canStartAction} onClick={() => setStarted(value => ({ ...value, review: true }))}>開始計費審核</Button> : <p>目前不可開始計費審核。等待客戶補充或歸戶完成後，請查看最新案件。</p>}
      </> },
      { id: "result", label: "結果與歷史", content: <>
        <p className="rounded-lg border p-3 text-sm">通知結果待確認不代表未認領或尚未送出；只查原紀錄，不重複發送 LINE。</p>
        <ClaimHistoryPanel packageId={record.id} active={active === "result"} refreshKey={historyRevision} />
      </> },
    ]} />
    <AdminRuleHelp title="認領作業說明">歸戶完成不等於完成計費審核；LINE 已受理也不等於送達或已讀。各工作保留原人工預覽與最後確認。返回清單後，本次已輸入內容與原操作結果仍保留。</AdminRuleHelp>
  </AdminRecordShell>;
}
