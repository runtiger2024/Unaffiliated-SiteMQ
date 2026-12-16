import { UiText } from "@/components/UiText";
import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import type { MallAdminOrderDTO, MallAdminInputs } from "@shared/mall";
import { Button } from "@/components/ui/button";
import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { useOrderWorkSafety } from "@/components/admin/workspace-12-order-safety";

export function MallCampaignEvidence({ order, refresh }: { order: MallAdminOrderDTO; refresh: () => Promise<void> }) {
  const scope = getWebSession(), lock = useRef(false);
  const [kind, setKind] = useState<"OUTBOUND" | "ANOMALY">("OUTBOUND");
  const [ref, setRef] = useState(""), [at, setAt] = useState(""), [reason, setReason] = useState(""), [message, setMessage] = useState("");
  const [pending, setPending] = useState<MallAdminInputs["recordCampaignEvidence"] | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const write = trpc.mallAdmin.recordCampaignEvidence.useMutation({ retry: false });
  const read = trpc.mallAdmin.campaignEvidenceReceipt.useQuery({ orderId: order.id, operationKey: pending?.operationKey ?? "not-sent" }, { enabled: false, retry: false });
  useOrderWorkSafety(!confirmed && (kind !== "OUTBOUND" || !!ref || !!at || !!reason), write.isPending || (!!pending && !confirmed));
  async function submit() {
    if (lock.current || pending || !ref.trim() || !reason.trim() || !at || !isCurrentWebSession(scope)) return;
    const occurredAt = new Date(at);
    if (!Number.isFinite(occurredAt.getTime())) { setMessage("請填寫有效的事件時間。"); return; }
    lock.current = true;
    const payload: MallAdminInputs["recordCampaignEvidence"] = { orderId: order.id, expectedOrderRevision: order.revision, operationKey: crypto.randomUUID(), kind, evidenceReference: ref.trim(), occurredAt: occurredAt.toISOString(), reason: reason.trim() };
    setPending(payload);
    try {
      const result = await write.mutateAsync(payload);
      if (!isCurrentWebSession(scope)) return;
      setConfirmed(result.state === "CONFIRMED");
      setMessage(result.state === "CONFIRMED" ? "原事件已確認；一般配送不等同海外出庫。" : "事件結果待確認，請核對原收據。勿重複送出。");
      await refresh();
    } catch { if (isCurrentWebSession(scope)) setMessage("事件結果待確認，請核對原收據。勿重複送出。"); }
    finally { lock.current = false; }
  }
  async function confirmOriginal() {
    if (!isCurrentWebSession(scope)) return;
    const result = await read.refetch();
    if (!isCurrentWebSession(scope)) return;
    const success = result.data?.state === "CONFIRMED";
    setConfirmed(success);
    setMessage(success ? "原事件收據已確認。" : "事件結果仍待確認，請勿重複送出。");
  }
  return <section className="space-y-3 rounded-xl border p-4">
    <h3>活動海外出庫／異常證據</h3>
    <p><UiText id="copy.12647990fb58763ea88d" fallback="只供核對海外實際出庫原證據；一般送達、updatedAt、到倉掃碼都不替代。已出庫只能異常，不回退歷史。" /></p>
    <fieldset disabled={!!pending || write.isPending}>
      <label>事件<select value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="OUTBOUND">海外出庫</option><option value="ANOMALY">出庫後業務異常</option></select></label>
      <label>原證據編號<input value={ref} onChange={e => setRef(e.target.value)} maxLength={160} /></label>
      <label>事件時間<input type="datetime-local" value={at} onChange={e => setAt(e.target.value)} /></label>
      <label>人工核對理由<input value={reason} onChange={e => setReason(e.target.value)} maxLength={2000} /></label>
    </fieldset>
    <AdminActionBar status={message || "請核對原證據與事件時間。"}>
      {!pending && <Button disabled={write.isPending} onClick={() => void submit()}>確認原事件</Button>}
      {pending && <Button variant="outline" disabled={read.isFetching} onClick={() => void confirmOriginal()}>核對原事件結果</Button>}
    </AdminActionBar>
  </section>;
}
