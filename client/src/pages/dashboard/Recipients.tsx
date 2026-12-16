import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AddressInput } from "@/components/AddressInput";
import { RecoverableSection } from "@/components/RecoverableSection";
import { OperationFeedback } from "@/components/OperationFeedback";
import { useWSRead, useWSSession, safeOperationError ,} from "@/lib/v402WS/state";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import type { Recipient } from "@/types/shipment";
export default function Recipients() {
  const session = useWSSession();
  return (<UserDashboardLayout>{session.accountId === null ? (<p><UiText id="copy.90163d72713e4e742f8b" fallback={"請登入後查看本人收件簿。"} /></p> ): (<RecipientsContent key={`${session.accountId}:${session.epoch}`} />)}</UserDashboardLayout>);
}
export function RecipientsContent() {
  const utils = trpc.useUtils(); const session = useWSSession(); const list = useWSRead("recipients", () => utils.recipients.list.fetch());
  const [edit, setEdit] = useState<Recipient | null | undefined>(undefined); const [state, setState] = useState<"not_sent" | "submitting" | "succeeded" | "unknown">("not_sent"); const [error, setError] = useState(""); const lock = useRef(false); const alive = useRef(true);
  const create = trpc.recipients.create.useMutation(), update = trpc.recipients.update.useMutation(), remove = trpc.recipients.delete.useMutation();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = () => alive.current && isCurrentWebSession(session);
  const save = async (form: { name: string; phone: string; address: string; idNumber: string; taxId: string; invoiceTitle: string; isDefault: boolean ;}) => {
    if (!current() || lock.current || state === "unknown") return; lock.current = true; setState("submitting"); setError("");
    try { const result = edit ? await update.mutateAsync({ id: edit.id, ...form }) : await create.mutateAsync(form); if (!current()) return;
      const valid = edit ? (result as { success?: boolean })?.success === true : Number.isSafeInteger((result as { id?: number })?.id) && (result as { id: number }).id > 0;
      if (!valid) { setState("unknown"); return; } setState("succeeded"); setEdit(undefined); void list.reload();
    } catch { if (current()) { setState("unknown"); setError("尚未確認保存結果，請先查看收件簿；請勿重複新增。"); } }
    finally { lock.current = false; }
  };
  const deleteItem = async (id: number) => { if (!current() || lock.current || state === "unknown" || !confirm("確定刪除此收件人？")) return; lock.current = true; setState("submitting"); try { const result = await remove.mutateAsync({ id }); if (current()) { setState(result?.success === true ? "succeeded" : "unknown"); void list.reload(); } } catch { if (current()) setState("unknown"); } finally { lock.current = false; } };
  return (<div className="space-y-5"><h1 className="text-2xl font-bold">收件人管理</h1><p><UiText id="copy.0bb255f2c22e4a296416" fallback={"可保存完整地址；快速帶入。"} /></p><Button disabled={state === "submitting" || state === "unknown"} onClick={() => { setState("not_sent"); setEdit(null); }}>新增收件人</Button>
    {state !== "not_sent" && (<OperationFeedback state={state} onViewRecord={() => { void list.reload(); }} successLabel="收件資料已儲存；派送費請以建立集運單時的確認畫面為準。" />)}{error && <p role="alert">{error}</p>}
    {edit !== undefined && (<RecipientForm key={`${session.epoch}:${edit?.id ?? "new"}`} defaults={edit ?? undefined} pending={state === "submitting" || state === "unknown"} onSave={save} onClose={() => setEdit(undefined)} />)}
    <RecoverableSection phase={list.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={list.hasConfirmedData} pending={list.pending} failureKind={list.failureKind} onRetryRead={list.reload} resourceLabel="收件簿" resetKey={session.epoch}>{list.value?.length ? (list.value.map(item => (<section key={item.id} className="rounded-lg border p-4 space-y-2"><h2>{item.name}{item.isDefault && "（預設）"}</h2><p>{item.phone}</p><p>{item.address}</p><Button variant="outline" disabled={lock.current || state === "unknown"} onClick={() => { setState("not_sent"); setEdit(item); }}>編輯收件人</Button><Button variant="outline" disabled={lock.current || state === "unknown"} onClick={() => { void deleteItem(item.id); }}>刪除收件人</Button></section>) )
        ): (<p>目前沒有收件人</p>)}</RecoverableSection>
  </div>);
}
export function RecipientForm({ defaults, pending, onSave, onClose ,}: { defaults?: Recipient; pending: boolean; onSave: (data: { name: string; phone: string; address: string; idNumber: string; taxId: string; invoiceTitle: string; isDefault: boolean ;}) => Promise<void>; onClose: () => void ;}) {
  const session = useWSSession(); const [address, setAddress] = useState(defaults?.address ?? ""); const lock = useRef(false); const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); if (lock.current || pending || !alive.current || !isCurrentWebSession(session)) return; const form = new FormData(event.currentTarget); lock.current = true; try { await onSave({ name: String(form.get("name") ?? ""), phone: String(form.get("phone") ?? ""), address, idNumber: String(form.get("idNumber") ?? ""), taxId: String(form.get("taxId") ?? ""), invoiceTitle: String(form.get("invoiceTitle") ?? ""), isDefault: form.get("isDefault") === "on" ,}); } finally { lock.current = false; } };
  return (<form onSubmit={event => { void submit(event); }} className="space-y-4 border rounded-lg p-4"><h2>{defaults ? "編輯收件人" : "新增收件人"}</h2><label className="block">姓名<Input name="name" required defaultValue={defaults?.name} /></label><label className="block">電話<Input name="phone" required defaultValue={defaults?.phone} /></label><AddressInput value={address} scopeKey={`${session.epoch}:${defaults?.id ?? "new"}`} onAddressChange={setAddress} required /><label className="block">身分證字號<Input name="idNumber" required defaultValue={defaults?.idNumber ?? ""} /></label><label className="block">統一編號<Input name="taxId" defaultValue={defaults?.taxId ?? ""} /></label><label className="block">發票抬頭<Input name="invoiceTitle" defaultValue={defaults?.invoiceTitle ?? ""} /></label><label className="customer-choice"><input name="isDefault" type="checkbox" defaultChecked={defaults?.isDefault} />設為預設收件人</label><p><UiText id="copy.2fd0e9badf1923f90d33" fallback={"派送費還未確認，也可先儲存地址；建立集運單前請再次確認地址。"} /></p><Button type="submit" disabled={pending}>保存收件人</Button><Button type="button" variant="outline" onClick={onClose}>關閉</Button></form>);
}
