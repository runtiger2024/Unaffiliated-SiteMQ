import { useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { getWebSession,isCurrentWebSession } from '@/lib/v402W0/session';
import type { MallAdminOrderDTO, MallAdminInputs } from '@shared/mall';
import { Button } from '@/components/ui/button';
export function MallCampaignEvidence({order,refresh}:{order:MallAdminOrderDTO;refresh:()=>Promise<void>}){
 const scope=getWebSession(),lock=useRef(false);const [kind,setKind]=useState<'OUTBOUND'|'ANOMALY'>('OUTBOUND');const [ref,setRef]=useState(''),[at,setAt]=useState(''),[reason,setReason]=useState(''),[message,setMessage]=useState('');
 const [pending,setPending]=useState<MallAdminInputs['recordCampaignEvidence']|null>(null);
 const write=trpc.mallAdmin.recordCampaignEvidence.useMutation({retry:false});
 const read=trpc.mallAdmin.campaignEvidenceReceipt.useQuery({orderId:order.id,operationKey:pending?.operationKey??'not-sent'},{enabled:false,retry:false});
 async function submit(){if(lock.current||pending||!ref.trim()||!reason.trim()||!at||!isCurrentWebSession(scope))return;lock.current=true;
 const payload:MallAdminInputs['recordCampaignEvidence']={orderId:order.id,expectedOrderRevision:order.revision,operationKey:crypto.randomUUID(),kind,evidenceReference:ref.trim(),occurredAt:new Date(at).toISOString(),reason:reason.trim()};setPending(payload);
 try{const result=await write.mutateAsync(payload);if(!isCurrentWebSession(scope))return;setMessage(result.state==='CONFIRMED'?'原事件已確認；不代表普通配送為海外出庫。':'結果未知，只查原key');await refresh();}catch{if(isCurrentWebSession(scope))setMessage('結果未知，保留原key，只查原事件，不重送。');}finally{lock.current=false;}}
 return <section className="space-y-3 rounded-xl border p-4"><h3>活動海外出庫／異常證據</h3><p>只供核對海外實際出庫原證據；一般送達、updatedAt、到倉掃碼都不替代。已出庫只能異常，不回退歷史。</p><fieldset disabled={!!pending||write.isPending}><label>事件<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="OUTBOUND">海外出庫</option><option value="ANOMALY">出庫後業務異常</option></select></label><label>原證據reference<input value={ref} onChange={e=>setRef(e.target.value)} maxLength={160}/></label><label>可靠事件時間<input type="datetime-local" value={at} onChange={e=>setAt(e.target.value)}/></label><label>人工核對理由<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000}/></label><Button onClick={()=>void submit()}>確認原事件與訂單CAS</Button></fieldset>{message&&<p role="status">{message}</p>}{pending&&<Button variant="outline" onClick={async()=>{if(!isCurrentWebSession(scope))return;const r=await read.refetch();if(isCurrentWebSession(scope))setMessage(r.data?.state==='CONFIRMED'?'原事件收據已確認':'UNKNOWN，查無不等於未commit；不重送');}}>只查原key收據</Button>}</section>;
}
