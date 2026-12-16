import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { useEffect, useState } from "react";
import type { CreateTRPCReact } from "@trpc/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { registerWebSessionCleaner } from "@/lib/v402W0/session";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ProtectionCandidateRootRouter } from "../../../../server/routers/transportProtectionCandidate";
import { PROTECTION_CANDIDATE_COPY, type ProtectionCandidateQuote, type ProtectionCandidateOperation, type ProtectionCandidateReceipt, type ProtectionCandidateCase } from "@shared/transportProtectionCandidate";
import { protectionMoney } from "./TransportProtectionDraft";
export const candidateTrpc=trpc as unknown as CreateTRPCReact<ProtectionCandidateRootRouter,unknown>;
export function useCandidateIsolation() {
  const cache=useQueryClient();
  useEffect(()=> { const predicate=(q:{queryKey:readonly unknown[]})=>Array.isArray(q.queryKey[0])&&q.queryKey[0][0]==="transportProtectionCandidate";
    const clear=async()=> { const p=cache.cancelQueries({predicate}); cache.removeQueries({predicate}); await p; }; const un=registerWebSessionCleaner(clear);return()=>{un();void clear();}; },[cache]);
}
export function CandidateDisclosure() { return <section className="feature-panel feature-warning space-y-3 p-5"><p>{PROTECTION_CANDIDATE_COPY.off}</p><p>{PROTECTION_CANDIDATE_COPY.scope}</p><p>{PROTECTION_CANDIDATE_COPY.voluntary}</p><p>{PROTECTION_CANDIDATE_COPY.manual}</p></section>; }
export function useCandidateOperation(accountId:number) {
  const utils=candidateTrpc.useUtils(),key=`protection-candidate-pending-v1-${accountId}`;
  const [pending,setPending]=useState<{kind:ProtectionCandidateOperation;operationKey:string}|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  useEffect(()=>{try{const raw=localStorage.getItem(key);if(raw){const p=JSON.parse(raw);if(!["POLICY","APPROVAL","SELECTION","CASE","REVIEW","SUPPLEMENT"].includes(p.kind)||!/^[A-Za-z0-9_-]{16,128}$/.test(p.operationKey))throw new Error();setPending(p);}setReady(true);}catch{setMessage("原操作識別待確認，不能新送出。");}},[key]);
  async function confirm(r:ProtectionCandidateReceipt,p:{kind:ProtectionCandidateOperation;operationKey:string}) {if(r.state!=="CONFIRMED"||r.kind!==p.kind||r.operationKey!==p.operationKey||r.canCharge!==false||r.canPay!==false)throw new Error("保存結果待確認。");localStorage.removeItem(key);if(localStorage.getItem(key)!==null)throw new Error("原操作紀錄未清除。");setPending(null);setMessage("已確認保存紀錄，不代表收費或付款。");await utils.transportProtectionCandidate.invalidate();}
  return {pending,busy,message,locked:!ready||busy||!!pending,
    async send<T>(kind:ProtectionCandidateOperation,fn:(operationKey:string)=>Promise<ProtectionCandidateReceipt<T>>) {if(!ready||busy||pending||localStorage.getItem(key))return;const p={kind,operationKey:crypto.randomUUID().replace(/-/g,"")};setBusy(true);try{localStorage.setItem(key,JSON.stringify(p));if(localStorage.getItem(key)!==JSON.stringify(p))throw new Error("原識別未可靠保存。");setPending(p);await confirm(await fn(p.operationKey),p);}catch(e){setPending(p);setMessage(`${e instanceof Error?e.message:"結果未知"} 請查原操作，不重送。`);}finally{setBusy(false);}},
    async recover(){if(!pending||busy)return;setBusy(true);try{const r=await utils.transportProtectionCandidate.getOperationReceipt.fetch(pending);if(r.state==="UNKNOWN")setMessage("原操作仍未知，不能換識別重送；請洽客服。");else await confirm(r,pending);}catch(e){setMessage(e instanceof Error?e.message:"結果待確認");}finally{setBusy(false);}},
  };
}
export function CandidateCaseSummary({value:c}:{value:ProtectionCandidateCase}) {
  const labels={SUBMITTED:"已提交",NEEDS_INFORMATION:"待補件",PENDING_REVIEW:"待審核",REJECTED:"已拒絕",COMPENSATION_PENDING_MANUAL_CONFIRMATION:"補償待人工確認"};
  return <article className="feature-record space-y-3 p-4"><h3>{c.id}・{labels[c.status]}</h3><p>僅已付主運費審查上限 {protectionMoney(c.reviewCeilingCents)}<UiText id="copy.0ffce51b3b1155de6f0a" fallback={"，不包含商品價值、不自動付款。"} /></p><details><summary>原因與遺失證據歷程</summary>{c.events.map(e=><div key={e.revision}><p>{e.occurredAt}・{e.reason}</p><p>私有附件 {e.documents.map(d=>d.documentId).join("、")||"無"}；可信遺失證據 {e.evidence?.sourceEventId??"尚未核定"}</p></div>)}</details></article>;
}
export function CandidateCustomerContent({accountId}:{accountId:number}) {
  const utils=candidateTrpc.useUtils(),op=useCandidateOperation(accountId),selections=candidateTrpc.transportProtectionCandidate.getMySelections.useQuery(undefined,{retry:false}),cases=candidateTrpc.transportProtectionCandidate.getMyCases.useQuery(undefined,{retry:false});
  const select=candidateTrpc.transportProtectionCandidate.select.useMutation({retry:false}),submit=candidateTrpc.transportProtectionCandidate.submitCase.useMutation({retry:false}),supplement=candidateTrpc.transportProtectionCandidate.supplementCase.useMutation({retry:false});
  const [shipmentId,setShipmentId]=useState(""),[q,setQuote]=useState<ProtectionCandidateQuote|null>(null),[selected,setSelected]=useState(false),[ack,setAck]=useState(false),[message,setMessage]=useState(""),[selectionId,setSelectionId]=useState(""),[units,setUnits]=useState(""),[documents,setDocuments]=useState(""),[reason,setReason]=useState("");
  const ids=(s:string)=>s.split(",").map(x=>x.trim()).filter(Boolean);
  return <main className="feature-page space-y-6"><FeatureHero title="運輸遺失保障・未開放" description={<UiText id="copy.d9eacad0c01c3f25f003" fallback={"目前未開放，僅供條款與資料核對；不執行收費或補償。"} />} /><CandidateDisclosure/>
    <Input aria-label="本人集運單識別" value={shipmentId} onChange={e=>{setShipmentId(e.target.value);setQuote(null);setSelected(false);setAck(false);}}/>
    <Button disabled={!shipmentId} onClick={()=>{setQuote(null);setSelected(false);setAck(false);void utils.transportProtectionCandidate.getQuote.fetch({shipmentId}).then(setQuote).catch(e=>setMessage(String(e.message)));}}><UiText id="copy.fb4f34afe6def67c8d4c" fallback={"讀取可信主運費與條款（不選購）"} /></Button>
    {q&&<section className="feature-panel space-y-4"><p>服務費 {protectionMoney(q.feeCents)}；{q.blockers.join("、")}</p><p className="whitespace-pre-wrap">{q.policy?.termsText}</p><label className="customer-choice"><input type="checkbox" disabled={!q.canSelect} checked={selected} onChange={e=>setSelected(e.target.checked)}/><UiText id="copy.f20989e6950fa37557ff" fallback={"本人自願逐單選用（未預選）"} /></label><label className="customer-choice"><input type="checkbox" disabled={!q.canSelect} checked={ack} onChange={e=>setAck(e.target.checked)}/><UiText id="copy.87cdda26e5e10e8da09d" fallback={"已讀本版條款、有償性質、僅運費及既有運送責任"} /></label><Button disabled={op.locked||!q.canSelect||!selected||!ack} onClick={()=>void op.send("SELECTION",operationKey=>select.mutateAsync({operationKey,shipmentId:q.shipmentId,fingerprint:q.fingerprint!,selected:true,acceptedTermsVersion:q.policy!.termsVersion,acknowledgedPaidNature:true,acknowledgedFreightOnly:true,acknowledgedExistingLiability:true}))}>保存同意（不執行收費）</Button></section>}
    <h2>已選用紀錄</h2>{selections.error||!selections.data?<p><UiText id="copy.b7a87efdec60a06e60f3" fallback={"本人選用紀錄待確認，不當成空紀錄。"} /></p>:selections.data.map(s=><p key={s.id}>{s.id}・{s.state}・{protectionMoney(s.feeCents)}・條款 {s.policy.termsVersion}</p>)}
    <section className="feature-panel space-y-4"><h2 className="feature-section-title font-bold">已核款選用的遺失案件</h2><p><UiText id="copy.f303a5adf5bacb3c9d45" fallback={"附件只能填本人私有上傳文件識別；不接受公開網址，不以圖片自判遺失。"} /></p><Input aria-label="原選用識別" value={selectionId} onChange={e=>setSelectionId(e.target.value)}/><Input aria-label="完整遺失終包識別逗號分隔" value={units} onChange={e=>setUnits(e.target.value)}/><Input aria-label="本人私有附件識別逗號分隔" value={documents} onChange={e=>setDocuments(e.target.value)}/><Textarea aria-label="案件中文說明" value={reason} onChange={e=>setReason(e.target.value)}/><Button disabled={op.locked||!selectionId||!units||!documents||reason.length<2} onClick={()=>void op.send("CASE",operationKey=>submit.mutateAsync({operationKey,selectionId,lostUnitIds:ids(units),documentIds:ids(documents),customerReason:reason}))}><UiText id="copy.3ad736df2e743750cb63" fallback={"提交人工審查，不自動補償"} /></Button></section>
    {cases.error||!cases.data?<p>案件資料待確認。</p>:cases.data.map(c=><div key={c.id}><CandidateCaseSummary value={c}/>{c.status==="NEEDS_INFORMATION"&&<Button disabled={op.locked||!documents||reason.length<2} onClick={()=>void op.send("SUPPLEMENT",operationKey=>supplement.mutateAsync({operationKey,caseId:c.id,expectedRevision:c.revision,documentIds:ids(documents),customerReason:reason}))}>補交原案件</Button>}</div>)}
    <p role="status">{message||op.message}</p>{op.pending&&<><p>{op.pending.operationKey}</p><Button disabled={op.busy} onClick={()=>void op.recover()}>只查原操作，不重送</Button></>}
  </main>;
}
export default function TransportProtectionCandidate() {const auth=useAuth();useCandidateIsolation();return <UserDashboardLayout>{auth.user?<CandidateCustomerContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id}/>:<p>請先登入。</p>}</UserDashboardLayout>;}
