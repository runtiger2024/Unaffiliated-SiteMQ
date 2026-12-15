import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/_core/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import { useQueryClient } from '@tanstack/react-query';
import { getWebSession, isCurrentWebSession } from '@/lib/v402W0/session';
import type { CreateTRPCReact } from '@trpc/react-query';
import type { BusinessMembershipRouter } from '../../../../server/routers/businessMembership';
import type { MembershipConfig, MembershipReceipt, MembershipApplication } from '../../../../shared/businessMembership';
import { emptyMembershipConfig, membershipConfigSchema } from '../../../../shared/businessMembership';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MembershipApplicationNotice } from '@/components/BusinessMembershipActions';
import { BusinessMembershipLifecycleAdmin } from '@/components/BusinessMembershipLifecycleAdmin';
/** Namespace-only type projection onto EXISTING authenticated tRPC provider; parent mounts it.
 * No duplicate client, URL, cookie handling or unsafe runtime fallback. */
const api=(trpc as unknown as {businessMembership:CreateTRPCReact<BusinessMembershipRouter,unknown>}).businessMembership;
const numericFields=[['annualFeeCents','年費（整數分）'],['spendingThresholdCents','滿額門檻（整數分）'],['discountBps','運費減免（bps；100=1%）'],['referralMultiplierBps','推薦倍率（10000=1倍）'],['validityDays','權益有效天數'],['spendingLookbackDays','累計回溯天數']] as const;
type Pending={kind:'CONFIG'|'REVIEW';operationKey:string;accountId:number};
function key(id:number){return `runpiggy_membership_admin_receipt_v1_${id}`;}
/** Session storage stores ONLY original request keys for UNKNOWN recovery, never config/data. */
export function BusinessMembershipAdmin(){const auth=useAuth();return auth.user?<MembershipAdminContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id}/>:null;}
function MembershipAdminContent({accountId}:{accountId:number}){
 const config=api.adminConfig.useQuery(undefined,{retry:false,refetchOnWindowFocus:false}),list=api.adminApplications.useQuery(undefined,{retry:false,refetchOnWindowFocus:false});
 const save=api.saveConfig.useMutation({retry:false}),review=api.review.useMutation({retry:false});
 const queryClient=useQueryClient(),scope=useRef(getWebSession());
 const current=()=>alive.current&&isCurrentWebSession(scope.current)&&scope.current.accountId===accountId;
 const [draft,setDraft]=useState<MembershipConfig>(emptyMembershipConfig),[version,setVersion]=useState<number|null>(null),[dirty,setDirty]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[pending,setPending]=useState<Pending|null>(null),[loadingPending,setLoadingPending]=useState(true),[busy,setBusy]=useState(false),[lockFailed,setLockFailed]=useState(false);
 const [selected,setSelected]=useState<MembershipApplication|null>(null),[reference,setReference]=useState(''),[amount,setAmount]=useState(''),[note,setNote]=useState('');
 const lock=useRef(false),alive=useRef(true);
 const receipt=api.operationReceipt.useQuery({kind:pending?.kind??'CONFIG',operationKey:pending?.operationKey??'not_a_real_operation_key'},{enabled:false,retry:false});
 useEffect(()=>{alive.current=true;try{const raw=sessionStorage.getItem(key(accountId));if(raw){const p=JSON.parse(raw);if(p.accountId!==accountId||!['CONFIG','REVIEW'].includes(p.kind)||!/^[-A-Za-z0-9_]{16,128}$/.test(p.operationKey))throw new Error('原操作鎖格式異常');setPending(p);}}catch{setLockFailed(true);setError('原操作鎖無法確認，請聯繫客服，不得保存或核款');}finally{setLoadingPending(false);}return()=>{alive.current=false;const filter={predicate:(q:{queryKey:readonly unknown[]})=>{const head=q.queryKey[0];return (Array.isArray(head)?head[0]:head)==='businessMembership';}};void queryClient.cancelQueries(filter);queryClient.removeQueries(filter);};},[accountId]);
 useEffect(()=>{if(config.data&&version===null){setDraft(config.data.config);setVersion(config.data.version);}},[config.data,version]);
 function update<K extends keyof MembershipConfig>(name:K,value:MembershipConfig[K]){setDraft(v=>({...v,[name]:value}));setDirty(true);}
 function persist(p:Pending){sessionStorage.setItem(key(accountId),JSON.stringify(p));if(sessionStorage.getItem(key(accountId))!==JSON.stringify(p))throw new Error('原操作識別無法保存，尚未送出');setPending(p);}
 function complete(p:Pending,r:MembershipReceipt){if(r.state!=='CONFIRMED'||r.operationKey!==p.operationKey||r.kind!==p.kind){setNotice('原操作仍為 UNKNOWN，請查原收據，不得換識別重送');return;}sessionStorage.removeItem(key(accountId));if(sessionStorage.getItem(key(accountId)))throw new Error('原操作鎖未清除');setPending(null);setNotice('伺服器收據已確認');if(r.result?.config&&typeof r.result.version==='number'){setDraft(r.result.config);setVersion(r.result.version);setDirty(false);}if(r.result?.application)setSelected(r.result.application);void config.refetch();void list.refetch();}
 async function run(kind:'CONFIG'|'REVIEW',decision?:'APPROVE'|'REJECT'){
  if(lock.current||pending||loadingPending||lockFailed||version===null||config.error||list.error||config.isFetching||list.isFetching||!current())return;lock.current=true;setBusy(true);setError('');
  const p:Pending={kind,operationKey:crypto.randomUUID(),accountId};
  try{
   if(kind==='CONFIG'){const valid=membershipConfigSchema.parse(draft);persist(p);const r=await save.mutateAsync({operationKey:p.operationKey,expectedVersion:version,config:valid});if(current())complete(p,r);}
   else {if(!selected||!/^\d+$/.test(amount)||!Number.isSafeInteger(Number(amount))||!reference.trim()||!note.trim())throw new Error('請核對銀行流水、精確整數分及原因');persist(p);const r=await review.mutateAsync({operationKey:p.operationKey,applicationId:selected.id,expectedVersion:selected.version,decision:decision!,bankReference:reference,confirmedAmountCents:Number(amount),note});if(current())complete(p,r);}
  }catch(e){if(current())setError(e instanceof Error?e.message:'原操作結果待確認');}finally{lock.current=false;if(current())setBusy(false);}
 }
 async function reconcile(){if(!pending||lock.current||!current())return;lock.current=true;setBusy(true);try{const r=await receipt.refetch();if(r.data&&current())complete(pending,r.data);}catch(e){if(current())setError(String(e));}finally{lock.current=false;if(current())setBusy(false);}}
 const disabled=busy||!!pending||loadingPending||lockFailed||version===null||!!config.error||!!list.error||config.isFetching||list.isFetching;
 const parsed=membershipConfigSchema.safeParse(draft);
 return <Card className="min-w-0 border-primary/20 [overflow-wrap:anywhere] [&_button]:max-w-full [&_button]:h-auto [&_button]:shrink [&_input]:min-w-0 [&_select]:min-w-0 [&_label]:min-w-0 [&_label]:block"><CardHeader><CardTitle>商業會員正式設定與核款</CardTitle></CardHeader><CardContent className="min-w-0 space-y-4 text-base">
  <p>一般等級、免費推廣大使與付費商業會員獨立。空白數值為 null，不收費、不套舊年費。新版本不覆寫已核准權益快照。</p>
  <details><summary className="min-h-11 cursor-pointer">？方案與核款規則</summary><p className="leading-7">所有金額採整數分，設定完整才能啟用。累計基礎須明確選擇「已完成且送達集運實付總額減退款」，不含待付款／積分／儲值。運費與普通等級取較優，不疊加；推薦只作用於 COIN_V1，不改歷史 POINTS，不新增提領。</p></details>
  {config.error?<p role="alert">設定讀取失敗：{config.error.message}</p>:null}
  <p>服務端設定版本：{version??'讀取中'}{dirty?'；有未保存草稿（重新讀取不覆蓋）':''}</p>
  <Label className="block">方案版本<Input value={draft.revision??''} disabled={disabled} placeholder="尚未設定；每次保存新版本" onChange={e=>update('revision',e.target.value.trim()||null)}/></Label>
  <div className="grid gap-4 md:grid-cols-2">{numericFields.map(([name,label])=><Label key={name}>{label}<Input inputMode="numeric" value={draft[name]??''} disabled={disabled} placeholder="尚未設定" onChange={e=>{const raw=e.target.value;if(raw===''||/^\d+$/.test(raw))update(name,raw===''?null:Number(raw));}}/></Label>)}</div>
  <Label className="block">滿額計算基礎<select className="block w-full min-h-11 border rounded p-2" value={draft.spendingBasis??''} disabled={disabled} onChange={e=>update('spendingBasis',e.target.value==='DELIVERED_SHIPMENT_PAID_TOTAL_V1'?'DELIVERED_SHIPMENT_PAID_TOTAL_V1':null)}><option value="">尚未設定</option><option value="DELIVERED_SHIPMENT_PAID_TOTAL_V1">已完成且送達集運實付總額減退款 V1</option></select></Label>
  <Label className="block">會員條款<Textarea value={draft.termsText??''} disabled={disabled} rows={5} onChange={e=>update('termsText',e.target.value||null)}/></Label>
  <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={draft.enabled} disabled={disabled} onChange={e=>update('enabled',e.target.checked)}/>啟用新申請（必須所有設定完整）</label>
  {!parsed.success?<p role="alert">{parsed.error.issues.map(i=>i.path.join('.')+': '+i.message).join('；')}</p>:null}
  <div className="flex gap-3 flex-wrap"><Button disabled={disabled||!parsed.success} onClick={()=>void run('CONFIG')}>保存至伺服器新版本</Button><Button variant="outline" disabled={busy} onClick={()=>{void config.refetch();void list.refetch();}}>重新讀取（保留草稿）</Button>{pending?<Button variant="outline" disabled={busy} onClick={()=>void reconcile()}>查原操作收據</Button>:null}</div>
  {pending?<p role="status">原 {pending.kind} 操作結果待確認，禁止重送。識別：{pending.operationKey}</p>:null}{error?<p role="alert" className="text-destructive">{error}</p>:null}{notice?<p role="status">{notice}</p>:null}
  <BusinessMembershipLifecycleAdmin accountId={accountId} onInspect={a=>{setSelected(a);setAmount(String(a.snapshot.annualFeeCents??''));setReference('');setNote('');}}/>
  <h3 className="text-xl font-bold pt-4">本人申請／銀行憑證核款（最近100筆）</h3>
  {list.error?<p role="alert">申請列表讀取失敗：{list.error.message}</p>:null}
  {list.data?.map(a=><div key={a.id} className="border rounded p-3 space-y-2"><p>會員 #{a.accountId} · {a.status} · v{a.version} · {a.snapshot.revision}</p><p>應核款 {a.snapshot.annualFeeCents??'未設定'} 分；已確認累計 {a.spending.amountCents} 分</p><p>起訖：{a.startsAt??'未核准'} ～ {a.endsAt??'未核准'}</p><Button variant="outline" disabled={disabled} onClick={()=>{setSelected(a);setAmount(String(a.snapshot.annualFeeCents??''));setReference('');setNote('');}}>檢視此申請與憑證</Button></div>)}
  {selected?<section className="border rounded p-4 space-y-3"><h4>核對會員 #{selected.accountId} · 申請 {selected.id}</h4><p>快照 {selected.snapshot.revision}；條款：{selected.snapshot.termsText}</p><p>憑證狀態：{selected.proof?.state??'無'}；末五碼：{selected.proof?.accountLast5??'無'}；時間：{selected.proof?.transferredAt??'無'}</p>{selected.proof?.url?<a target="_blank" rel="noopener noreferrer" className="underline text-primary" href={selected.proof.url}>開啟本人原憑證（僅人工核對，不自動判付款）</a>:null}
   <MembershipApplicationNotice application={selected}/>
   <Label className="block">銀行唯一入款流水（不得借用已付訂單）<Input value={reference} disabled={disabled} onChange={e=>setReference(e.target.value)}/></Label><Label className="block">實際核對金額（整數分）<Input value={amount} inputMode="numeric" disabled={disabled} onChange={e=>setAmount(e.target.value)}/></Label><Label className="block">核對說明／拒絕原因<Textarea value={note} disabled={disabled} onChange={e=>setNote(e.target.value)}/></Label>
   <div className="flex gap-3 flex-wrap"><Button disabled={disabled||!['AWAITING_PROOF','SUBMITTED'].includes(selected.status)||Number(amount)!==selected.snapshot.annualFeeCents} onClick={()=>void run('REVIEW','APPROVE')}>核款並開通快照期間</Button><Button variant="outline" disabled={disabled||!['AWAITING_PROOF','SUBMITTED'].includes(selected.status)} onClick={()=>void run('REVIEW','REJECT')}>拒絕本次申請</Button></div>
  </section>:null}
 </CardContent></Card>;
}
