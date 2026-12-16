import { UiText } from "@/components/UiText";
import { hasPrimaryCancellation, shipmentPrimaryStatus, type ShipmentCancellationDisplay } from "@shared/shipmentCancellationDisplay";
import { useEffect, useRef, useState } from "react";
import { trpc } from "../trpc";
import { Button } from "@/components/ui/button";
import { PackagePhoto } from "@/components/PackagePhoto";
import { RecoverableSection } from "@/components/RecoverableSection";
import { OperationFeedback } from "@/components/OperationFeedback";
import type { CustomerFeeSummary } from "@shared/customerFeeSummary";
import { estimateFeeSummary, customerFeeSummary, savedMoney ,} from "@shared/customerFeeSummary";
import type { CustomerFeeDocumentMeta } from "@shared/customerFeeDocument";
import { shipmentFeeDocument, estimateFeeDocument, escapeFeeHtml ,} from "@shared/customerFeeDocument";
import type { PaymentProofReview } from "@shared/paymentProof";
import { shipmentCustomerGuidance, shipmentPublicReasonCopy ,} from "@shared/shipmentCustomerGuidance";
import { formatShipmentInstant } from "@shared/shipmentFreshness";
import { createProofAttempt, loadPendingShipmentProof, restoreProofAttempt, newWSKey, useWSSession, useWSRead, moneyText, type ProofConditions ,} from "./state";
import { isCurrentWebSession } from "../v402W0/session";
export function feeSummaryForShipment(row: { customerFeeSummary?: CustomerFeeSummary; breakdownJson?: unknown; totalCost?: unknown; paymentSurcharge?: unknown; pointsDiscount?: unknown ;}, pending: boolean) {
  if (pending) return customerFeeSummary({ phase: "packing_required", total: null });
  if (row.customerFeeSummary) return row.customerFeeSummary;
  const total = savedMoney(row.totalCost), surcharge = row.paymentSurcharge === undefined ? 0 : savedMoney(row.paymentSurcharge);
  return customerFeeSummary({ phase: "recorded", breakdown: row.breakdownJson, total: total !== null && surcharge !== null ? total + surcharge : null, paymentSurcharge: row.paymentSurcharge, pointsDiscount: row.pointsDiscount ,});
}
export function FeeSummary({ summary }: { summary: CustomerFeeSummary }) {
  return (<section aria-label="費用明細" className="space-y-3 rounded-lg border p-4 text-sm">
    <h3 className="font-semibold">費用明細</h3>
    <dl className="space-y-2">{summary.rows.map(row => (<div key={row.id} className="flex flex-wrap justify-between gap-2"><dt>{row.label}{!row.includedInTotal && "（未含）"}</dt><dd>{moneyText(row.amount)}</dd></div>))}</dl>
    <p className="border-t pt-3 font-semibold">{summary.phase === "estimate" ? "預估合計" : summary.phase === "packing_required" || summary.phase === "unavailable" ? "費用待確認" : "本單費用"}：{moneyText(summary.total)}</p>
    <p role="status">{summary.notice}</p>
  </section>);
}
export function FeeDocumentMeta({ meta, exportedAt ,}: { meta: CustomerFeeDocumentMeta; exportedAt?: Date | string ;}) {
  return (<section aria-label="費用文件日期" className="space-y-1 text-sm">
    <p>報價編號：{meta.quoteNo ?? "未提供"}</p><p>集運單號：{meta.shipmentNo ?? "尚未建立"}</p>
    <p>報價日期：{formatShipmentInstant(meta.quotedAt) ?? "未提供"}</p><p>核對日期：{formatShipmentInstant(meta.checkedAt) ?? "未提供"}</p>
    <p>核對狀態：{meta.checkStatus === "estimated" ? "僅供預估，不是付款保證" : meta.checkStatus === "checked" ? "費用已核對，不代表款項已核准" : "待確認"}</p>
    {exportedAt && (<p>文件產生日期：{formatShipmentInstant(exportedAt) ?? "未提供"}</p>)}
  </section>);
}
export function feeDocumentLines(meta: CustomerFeeDocumentMeta, exportedAt: Date | string) {
  return [`報價編號：${meta.quoteNo ?? "未提供"}`, `集運單號：${meta.shipmentNo ?? "尚未建立"}`, `報價日期：${formatShipmentInstant(meta.quotedAt) ?? "未提供"}`, `核對日期：${formatShipmentInstant(meta.checkedAt) ?? "未提供"}`, `核對狀態：${meta.checkStatus === "estimated" ? "僅供預估，不是付款保證" : meta.checkStatus === "checked" ? "費用已核對，不代表款項已核准" : "待確認"}`, `文件產生日期：${formatShipmentInstant(exportedAt) ?? "未提供"}`,];
}
export function wsFeeHtml(summary: CustomerFeeSummary, meta: CustomerFeeDocumentMeta, exportedAt: Date | string) {
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>費用明細</title><style>body{font-family:"Microsoft JhengHei",sans-serif;padding:24px;color:#203eaa}table{width:100%;border-collapse:collapse}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}</style></head><body><h1>小跑豬費用明細</h1>${feeDocumentLines(meta, exportedAt).map(line => `<p>${escapeFeeHtml(line)}</p>`).join("")}<table>${summary.rows.map(row => `<tr><th>${escapeFeeHtml(row.label)}${row.includedInTotal ? "" : "（未含）"}</th><td>${moneyText(row.amount)}</td></tr>`).join("")}</table><p>${summary.phase === "estimate" ? "預估合計" : "本單費用"}：${moneyText(summary.total)}</p><p>${escapeFeeHtml(summary.notice)}</p></body></html>`;
}
export { estimateFeeSummary, estimateFeeDocument, shipmentFeeDocument };
export function LogisticsInfo({ shipment, pending = false ,}: { shipment: { status: string; cancellation?: ShipmentCancellationDisplay; logisticsLastChangedAt?: unknown; logisticsLastChangeKind?: string | null; dataReadAt?: unknown; customerGuidance?: ReturnType<typeof shipmentCustomerGuidance>; trackingNumberTW?: string | null; completedAt?: Date | string | null ;}; pending?: boolean ;}) {
  const guidance = hasPrimaryCancellation(shipment) ? { currentWork: shipmentPrimaryStatus(shipment, "取消進度待核對"), memberInstruction: shipment.status === "CANCELLED" ? "本次集運已取消，款項及退款請依原紀錄另行核對。" : "取消尚未完成，請查詢本單取消進度；原付款及退款分開核對。" } : pending ? shipmentCustomerGuidance({ status: shipment.status, packingRequired: true ,}) : (shipment.customerGuidance ?? shipmentCustomerGuidance({ status: shipment.status, trackingNumber: shipment.trackingNumberTW, completedAt: shipment.completedAt ,}));
  return (<section aria-label="物流摘要" className="space-y-1 text-sm">
    <p>物流最後異動：{formatShipmentInstant(shipment.logisticsLastChangedAt) ?? "未提供"}{shipment.logisticsLastChangeKind === "CONFIRM_COMPLETE" && "（已確認收貨）"}</p>
    <p>目前作業：{guidance.currentWork}</p><p>小提示：{guidance.memberInstruction}</p>
  </section>);
}
const proofStates: Record<PaymentProofReview["displayState"], string> = { NOT_PAYABLE: "待打包核對，尚無應付金額", AWAITING_PROOF: "尚未提交憑證", WAITING_REVIEW: "憑證已送出，等待人工核款", REVIEWING: "人工核款中", UNREADABLE: "憑證不可讀，請重拍完整清晰的憑證", DETAIL_MISMATCH: "資料不符，請核對金額及日期後補傳", REJECTED: "憑證需補傳", APPROVED: "款項已核准", UNKNOWN: "目前付款資格待確認" ,};
const eventLabels: Record<string, string> = { SUBMITTED: "憑證已送出", LEGACY_CAPTURE: "較早憑證紀錄", REVIEW_STARTED: "開始人工核對", REJECTED: "憑證已退回", APPROVED: "款項已核准" ,};
export function ProofReviewView({ review }: { review: PaymentProofReview }) {
  return (<section aria-label="核款進度" className="space-y-3 border rounded-lg p-4 text-sm">
    <h3 className="font-semibold">核款進度</h3><p>{proofStates[review.displayState] ?? proofStates.UNKNOWN}</p>
    {["WAITING_REVIEW", "REVIEWING"].includes(review.displayState) && (<p><UiText id="copy.fccb798c5713761a3af7" fallback={"仍須人工核對，請勿重複轉帳。"} /></p>)}
    {review.reasonCode && review.customerReason && (<p>{review.customerReason}</p>)}
    <p>本次憑證送出：{formatShipmentInstant(review.submittedAt) ?? "未提供"}</p><p>核款最後異動：{formatShipmentInstant(review.lastUpdatedAt) ?? "未提供"}</p>
    {["WAITING_REVIEW", "REVIEWING"].includes(review.displayState) && (<p>目前等待時間：{Number.isFinite(review.waitingAgeSeconds) && review.waitingAgeSeconds !== null && review.waitingAgeSeconds >= 0 ? `${Math.floor(review.waitingAgeSeconds / 60)} 分鐘` : "未知"}<UiText id="copy.34051202d2e0ef9d27ef" fallback={"（依目前取得資料，非核款承諾）"} /></p>)}
    {review.history.length ? (<ol className="space-y-3">{review.history.filter(event => eventLabels[event.eventType]).map(event => (<li key={event.id}><p>{eventLabels[event.eventType]}：{formatShipmentInstant(event.originalSubmittedAt ?? event.createdAt) ?? "時間未提供"}</p>{event.reasonCode && event.customerReason && (<p>{event.customerReason}</p>)}{event.proofUrl && /^https:\/\//.test(event.proofUrl) && (<PackagePhoto candidates={[{ uri: event.proofUrl, kind: "product", caption: "付款憑證原件" ,},]} className="max-w-xs" />)}</li>))}</ol> ): (<p>較早憑證紀錄未提供。</p>)}
  </section>);
}
export function ShipmentProofPanel(props: { id: number; revision: number; paymentMethod: string | null; packingPending: boolean; blocked?:boolean; onLock?:(locked:boolean)=>void ;}) { const session = useWSSession(); return <ScopedProofPanel key={`${session.epoch}:${props.id}`} {...props} />; }
export function ScopedProofPanel({ id, revision, paymentMethod, packingPending,blocked=false,onLock ,}: { id: number; revision: number; paymentMethod: string | null; packingPending: boolean; blocked?:boolean; onLock?:(locked:boolean)=>void ;}) {
  const utils = trpc.useUtils(); const session = useWSSession();
  const progress = useWSRead(`shipment-proof:${id}`, () => utils.shipments.paymentProgress.fetch({ id }), true, value => value.asOf);
  const latest = useWSRead(`shipment-proof-conditions:${id}`, () => utils.shipments.getById.fetch({ id }), true, value => value.dataReadAt);
  const mutation = trpc.shipments.submitProof.useMutation();
  const attempt = useRef<ReturnType<typeof createProofAttempt> | null>(null); const lock = useRef(false); const alive = useRef(true); const fileRef = useRef<HTMLInputElement>(null);
  const restored = useRef<ReturnType<typeof restoreProofAttempt> | null>(null);
  const [state, setState] = useState<|"not_sent" | "submitting" | "succeeded" | "rejected" | "unknown" | "checking">("not_sent");
  const [file, setFile] = useState<File | null>(null); const [error, setError] = useState("");
  const lockCallback=useRef(onLock);lockCallback.current=onLock;
  useEffect(()=>{lockCallback.current?.(["submitting","unknown","checking"].includes(state));},[state]);
  useEffect(() => {
    alive.current = true;
    try {
      const lookup = loadPendingShipmentProof(session, id);
      if (lookup) {
        restored.current = restoreProofAttempt(lookup, session, current); setState("unknown");
        // Existing OperationFeedback owns the once-per-identity automatic GET.
        // No competing mount GET, POST/upload or photo/form restoration here.
      }
    } catch { if (current()) { setState("unknown"); setError("原憑證送出紀錄暫時無法讀取，請先核對本單紀錄，勿重新送出。"); } }
    return () => { alive.current = false; attempt.current?.invalidate(); restored.current?.invalidate(); if (fileRef.current) fileRef.current.value = ""; };
  }, [id, session.epoch]);
  const identity = useRef(`${session.accountId}:${session.epoch}:${id}`); identity.current = `${session.accountId}:${session.epoch}:${id}`;
  const current = () => alive.current && identity.current === `${session.accountId}:${session.epoch}:${id}` && isCurrentWebSession(session);
  const conditions: ProofConditions = { id, expectedRevision: latest.value?.revision ?? revision, expectedProofEventId: progress.value?.proofEventId ?? null, canSubmitProof: !blocked && latest.value?.proofReview?.canSubmitProof === true && progress.value?.canSubmitProof === true && latest.value.proofReview.proofEventId === progress.value.proofEventId, paymentMethod, packingPending ,};
  const submit = async () => {
    if (blocked || !current() || lock.current || state !== "not_sent" || !file) return;
    if (!["image/jpeg", "image/png", "image/heic"].includes(file.type) || file.size > 5 * 1024 * 1024) { setError("請使用5MB以內的JPEG、PNG或HEIC圖片。"); return; }
    try { attempt.current = createProofAttempt(conditions, newWSKey(), session, current); } catch { setError("請重新讀取本單付款資格後再試。"); return; }
    if (!attempt.current.prepare()) { setError("無法保存原送出查詢紀錄，照片與憑證尚未送出。"); return; }
    lock.current = true; lockCallback.current?.(true); setState("submitting"); setError("");
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", body, credentials: "include" ,}); const uploaded = await response.json();
      if (!current()) return;
      if (!response.ok || typeof uploaded?.url !== "string") { restored.current = restoreProofAttempt({kind:"shipment_proof",shipmentId:id,key:attempt.current.key,action:"SUBMITTED"}, session, current); setState("unknown"); setError("照片處理結果尚未確認，請保留原送出紀錄並核對，勿重新上傳。"); return; }
      const accepted = await attempt.current.submit(uploaded.url, input => mutation.mutateAsync(input));
      if (!current()) return; setState(attempt.current.state);
      if (accepted) { setFile(null); if (fileRef.current) fileRef.current.value = ""; void progress.reload(); void latest.reload(); void utils.shipments.list.invalidate(); void utils.shipments.getById.invalidate(); }
    } catch { if (current()) { if (attempt.current.state === "not_sent") restored.current = restoreProofAttempt({kind:"shipment_proof",shipmentId:id,key:attempt.current.key,action:"SUBMITTED"}, session, current); setState("unknown"); setError("照片或憑證處理結果尚未確認，請查看原送出紀錄。"); } }
    finally { lock.current = false; }
  };
  const confirm = async () => { const own = restored.current ?? attempt.current; if (!current() || lock.current || !own) return; lock.current = true; setState("checking"); try { const accepted = await own.confirm(input => utils.shipments.proofReceipt.fetch(input, { staleTime: 0, retry: false ,})); if (!current() || own !== (restored.current ?? attempt.current)) return; setState(own.state); if (accepted) { setFile(null); if (fileRef.current) fileRef.current.value = ""; setError(""); } void progress.reload(); void latest.reload(); } finally { lock.current = false; } };
  return (<div className="space-y-3" id="shipment-proof">
    <RecoverableSection phase={progress.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={progress.hasConfirmedData} pending={progress.pending} failureKind={progress.failureKind} onRetryRead={progress.reload} resourceLabel="核款進度" resetKey={`${session.epoch}:${id}`}>{progress.value && <ProofReviewView review={progress.value} />}</RecoverableSection>
    {state !== "not_sent" && (<OperationFeedback operationIdentity={restored.current ?? attempt.current} state={state} onViewRecord={confirm} onConfirmResult={confirm} successLabel="憑證已送出，仍須人工核款；請勿重複轉帳。" />)}
    {error && <p role="alert">{error}</p>}
    {conditions.canSubmitProof && !packingPending && paymentMethod === "TRANSFER" && (<section className="space-y-3 rounded-lg border p-4"><h3>重新上傳／提交憑證</h3><input ref={fileRef} aria-label="選擇付款憑證" type="file" hidden accept="image/jpeg,image/png,image/heic" disabled={state !== "not_sent" || progress.pending || latest.pending} onChange={event => {
      if (!current() || lock.current || state !== "not_sent") return;
      const selected = event.target.files?.[0] ?? null;
      if (selected && (!["image/jpeg", "image/png", "image/heic"].includes(selected.type) || selected.size > 5 * 1024 * 1024)) { setFile(null); event.target.value = ""; setError("請使用5MB以內的JPEG、PNG或HEIC圖片。"); return; }
      setFile(selected); setError("");
    }} /><button type="button" aria-label="選擇轉帳憑證" aria-describedby="shipment-proof-file-help" disabled={state !== "not_sent" || progress.pending || latest.pending} onClick={() => { if (current() && !lock.current && state === "not_sent") fileRef.current?.click(); }} className="block w-full max-w-lg rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"><img src="https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/HfvrdevUQzkkmIHa.png" alt="選擇轉帳憑證" width={1000} height={160} className="h-auto w-full" /></button><p id="shipment-proof-file-help">JPEG、PNG 或 HEIC，5MB 以內。</p>{file && (<p role="status" className="break-all">已選擇：{file.name}</p>)}<p><UiText id="copy.eefe865f81831b9ad02b" fallback={"上傳不代表核款完成；請勿重複轉帳。"} /></p><Button type="button" busy={state === "submitting" || state === "checking"} disabled={!file || state !== "not_sent" || progress.pending || latest.pending} onClick={() => { void submit(); }}>送出憑證</Button></section>)}
  </div>);
}
