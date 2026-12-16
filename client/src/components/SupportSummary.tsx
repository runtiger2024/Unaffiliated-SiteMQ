import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog';
import { SUPPORT_ISSUES, formatSupportSummary, validateSupportDraft, type SupportDraft, type SupportIssueType } from '@/lib/supportSummary';
import { getWebSession, isCurrentWebSession, subscribeWebSession } from '@/lib/v402W0/session';
export interface SupportSummaryProps { screenLabel?: string; triggerClassName?: string; resetKey?: string | number }
export function SupportSummary({ screenLabel = '畫面操作', triggerClassName, resetKey = '' }: SupportSummaryProps) {
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return <SupportSummaryForm key={`${scope.epoch}:${resetKey}:${screenLabel}`} screenLabel={screenLabel} triggerClassName={triggerClassName} />;
}
function SupportSummaryForm({ screenLabel, triggerClassName }: SupportSummaryProps) {
  const [open, setOpen] = useState(false);
  const initial: SupportDraft = { issueType: 'screen', description: '', includeReference: false, reference: { kind: 'tracking', value: '' }, includeScreenSummary: true, screenLabel: screenLabel ?? '畫面操作' };
  const [draft, setDraft] = useState(initial); const [preview, setPreview] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const generation = useRef(0); const lock = useRef(false);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; generation.current++; }; }, []);
  const renderedScope = getWebSession();
  const edit = (patch: Partial<SupportDraft>) => { generation.current++; setDraft(previous => ({ ...previous, ...patch })); setPreview(''); setMessage(''); setBusy(false); };
  const close = (value: boolean) => { generation.current++; setOpen(value); if (!value) { setDraft(initial); setPreview(''); setMessage(''); setBusy(false); } };
  const copy = async () => {
    if (!preview || lock.current || !alive.current || !isCurrentWebSession(renderedScope)) return; const expected = renderedScope; const turn = generation.current;
    lock.current = true; setBusy(true); setMessage('');
    try {
      if (!isCurrentWebSession(expected) || !navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(preview);
      if (alive.current && isCurrentWebSession(expected) && turn === generation.current) setMessage('已複製，請開啟 LINE 後貼上並自行傳送。');
    } catch { if (alive.current && isCurrentWebSession(expected) && turn === generation.current) setMessage('暫時無法複製，請選取下方摘要手動複製。'); }
    finally { lock.current = false; if (alive.current && isCurrentWebSession(expected) && turn === generation.current) setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={close}><DialogTrigger asChild><Button variant="outline" className={triggerClassName}>整理問題摘要</Button></DialogTrigger>
    {open && <DialogContent className="max-h-[90dvh] overflow-y-auto text-sm leading-6"><DialogTitle>整理客服問題摘要</DialogTitle><DialogDescription><UiText id="copy.cedc4baf09f79396cee1" fallback={"可直接使用原 LINE 客服，不必填寫摘要。摘要僅在目前畫面保留，不會自動傳送。"} /></DialogDescription>
      <p><UiText id="copy.cf9a1d029499cb137f7d" fallback={"請勿填寫密碼、驗證碼、銀行帳號、轉帳憑證、地址電話或其他個資。僅填寫您自己的案件編號。"} /></p>
      <label className="space-y-1">問題類型<select aria-label="問題類型" className="min-h-11 w-full rounded-md border p-2" value={draft.issueType} onChange={event => edit({ issueType: event.target.value as SupportIssueType })}>{Object.entries(SUPPORT_ISSUES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="space-y-1">簡短問題描述（選填）<textarea aria-label="簡短問題描述" maxLength={300} value={draft.description} onChange={event => edit({ description: event.target.value })} className="min-h-24 w-full rounded-md border p-2" /></label>
      <label className="customer-choice flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.includeScreenSummary} onChange={event => edit({ includeScreenSummary: event.target.checked })} />加入畫面名稱</label>
      <label className="customer-choice flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.includeReference} onChange={event => edit({ includeReference: event.target.checked })} />加入我填寫的案件編號</label>
      {draft.includeReference && <div className="space-y-2"><select aria-label="案件編號類型" className="min-h-11 w-full rounded-md border p-2" value={draft.reference?.kind} onChange={event => edit({ reference: { kind: event.target.value as 'tracking' | 'shipment' | 'mall_order', value: draft.reference?.value ?? '' } })}><option value="tracking">物流編號</option><option value="shipment">集運單號</option><option value="mall_order">商城訂單編號</option></select><input aria-label="自己的案件編號" maxLength={128} className="min-h-11 w-full rounded-md border p-2" value={draft.reference?.value ?? ''} onChange={event => edit({ reference: { kind: draft.reference?.kind ?? 'tracking', value: event.target.value } })} /><p><UiText id="copy.dcdd3210fbc2fb30337a" fallback={"此編號由您填寫，未經核對，不代表案件已成立。"} /></p></div>}
      <Button variant="outline" disabled={busy} onClick={() => { const result = validateSupportDraft(draft); if (result.ok) { setPreview(formatSupportSummary(result.draft)); setMessage('請確認摘要後再複製。'); } else { setPreview(''); setMessage(result.message); } }}>預覽摘要</Button>
      {preview && <><textarea aria-label="可手動複製的問題摘要" readOnly value={preview} className="min-h-32 w-full rounded-md border p-2" /><Button busy={busy} onClick={() => void copy()}>確認並複製摘要</Button></>}
      {message && <p role="status">{message}</p>}
      <Button asChild variant="outline"><a href="https://lin.ee/Z7Tv87f" target="_blank" rel="noopener noreferrer">開啟 LINE 客服</a></Button><p><UiText id="copy.dbca10f9f24eeb20c237" fallback={"若未能開啟，可重試官方連結，或手動複製摘要後到既有 LINE 對話貼上。"} /></p>
      <Button variant="ghost" onClick={() => close(false)}>關閉</Button>
    </DialogContent>}
  </Dialog>;
}
export default SupportSummary;
