import { formatMoneyCents } from "@/lib/money";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { CreateTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { registerWebSessionCleaner } from "@/lib/v402W0/session";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { PaymentRefundCompletionRootRouter } from "../../../../server/routers/paymentRefundCompletion";
export const financeCompletionTrpc=trpc as unknown as CreateTRPCReact<PaymentRefundCompletionRootRouter,unknown>;
export function parseRefundMoney(value:string):number {
  if(!/^\d+(\.\d{1,2})?$/.test(value))throw Error("請填非負金額，最多兩位小數；空白不是零。");
  const [whole,part=""]=value.split("."),n=BigInt(whole)*BigInt(100)+BigInt(part.padEnd(2,"0"));
  if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error("金額超過安全範圍。");return Number(n);
}
type Pending={paymentId:number;kind:"APPROVAL"|"QUERY"|"CONFIRM";operationKey:string};
export function AdminRefundCompletionContent({accountId}:{accountId:number}) {
  const utils=financeCompletionTrpc.useUtils(),cache=useQueryClient(),storageKey=`finance-refund-pending-${accountId}`;
  const [paymentText,setPaymentText]=useState(""),[paymentId,setPaymentId]=useState<number|null>(null),[amount,setAmount]=useState(""),[main,setMain]=useState(""),[evidence,setEvidence]=useState(""),[allocation,setAllocation]=useState<Record<string,string>>({}),[pending,setPending]=useState<Pending|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[observation,setObservation]=useState<{reference:string;refundOperationKey:string;matching:boolean}|null>(null),[ack,setAck]=useState(false);
  const snapshot=financeCompletionTrpc.paymentRefundCompletion.adminSnapshot.useQuery({paymentId:paymentId??0},{enabled:paymentId!==null,retry:false});
  const approve=financeCompletionTrpc.paymentRefundCompletion.adminApprovePartial.useMutation({retry:false}),query=financeCompletionTrpc.paymentRefundCompletion.adminQueryUnknown.useMutation({retry:false}),confirm=financeCompletionTrpc.paymentRefundCompletion.adminConfirmAccepted.useMutation({retry:false});
  useEffect(()=>{try{const raw=sessionStorage.getItem(storageKey);if(raw){const p=JSON.parse(raw);if(!["APPROVAL","QUERY","CONFIRM"].includes(p.kind)||!Number.isSafeInteger(p.paymentId)||!/^[A-Za-z0-9_-]{16,128}$/.test(p.operationKey))throw Error("原操作識別待確認");setPending(p);setPaymentId(p.paymentId);setPaymentText(String(p.paymentId));}setReady(true);}catch{setMessage("無法可靠讀取原操作；請找管理員協助，不重送。");}},[storageKey]);
  useEffect(()=>{const predicate=(q:{queryKey:readonly unknown[]})=>Array.isArray(q.queryKey[0])&&q.queryKey[0][0]==="paymentRefundCompletion";const clean=async()=>{const p=cache.cancelQueries({predicate});cache.removeQueries({predicate});setObservation(null);setAllocation({});await p;};const unregister=registerWebSessionCleaner(clean);return()=>{unregister();void clean();};},[cache]);
  async function accept(r:any,p:Pending) {
    if(r?.state!=="CONFIRMED"||r.kind!==p.kind||r.operationKey!==p.operationKey)throw Error("保存結果仍待確認。");
    if(p.kind==="QUERY"){setObservation(r.canConfirmAccepted?{reference:r.reference,refundOperationKey:r.refundOperationKey,matching:true}:null);setAck(false);setMessage(r.matching?"已查到原交易的明確退刷紀錄；UNKNOWN 仍鎖定，要由管理員另行確認。":"原查證已留紀錄，但證據不足，UNKNOWN 仍保留，不能重送。");}else setMessage(p.kind==="APPROVAL"?"已保存不可變的部分退款批准，尚未退刷。":"已明確確認原退刷動作接受；這不是銀行入帳證明。");
    sessionStorage.removeItem(storageKey);if(sessionStorage.getItem(storageKey)!==null)throw Error("原操作識別不能可靠清除。");setPending(null);await utils.paymentRefundCompletion.invalidate();
  }
  async function send(kind:Pending["kind"],fn:(operationKey:string)=>Promise<unknown>) {
    if(!ready||busy||pending||!paymentId||sessionStorage.getItem(storageKey))return;
    const p={paymentId,kind,operationKey:crypto.randomUUID().replace(/-/g,"")};setBusy(true);
    try{sessionStorage.setItem(storageKey,JSON.stringify(p));if(sessionStorage.getItem(storageKey)!==JSON.stringify(p))throw Error("原識別未可靠保存。");setPending(p);await accept(await fn(p.operationKey),p);}catch(e){setPending(p);setMessage(`${e instanceof Error?e.message:"結果未知"} 只查原操作，不換識別重送。`);}finally{setBusy(false);}
  }
  const locked=!ready||busy||!!pending;
  return <main className="space-y-4"><h1>信用卡退款・批准與原交易查證</h1><p>這裡只核定原主運費與查原退款。已開發票、已出貨、無權限或未知金融結果都會擋住。不把按鈕或綠界動作接受當成銀行入帳。</p>
    <nav aria-label="退款作業入口" className="rounded-lg border p-4 space-y-2">
      <p>從原訂單處理退款，系統沿用原付款、退貨與發票證據。下方付款編號工具只適用本頁原有的部分退款批准／未知退款查證。</p>
      <a className="block text-primary underline" href="/admin/shipments">物流退款：集運單詳情 → 取消與原款退款</a>
      <a className="block text-primary underline" href="/admin/mall/orders">商城退款：商城訂單詳情 → 退貨核准與原金流退款</a>
      <a className="block text-primary underline" href="/admin/payments">付款管理：查原付款及物流退款</a>
    </nav>
    <label>原付款編號<Input value={paymentText} disabled={locked} onChange={e=>setPaymentText(e.target.value)}/></label><Button disabled={locked||!/^\d+$/.test(paymentText)} onClick={()=>{setObservation(null);setAllocation({});setPaymentId(Number(paymentText));void snapshot.refetch();}}>讀取原付款、終包與剩餘金額</Button>
    {snapshot.error&&<p role="alert">{snapshot.error.message}。沒有讀到不當成零或已通過。</p>}
    {snapshot.data&&!snapshot.error&&<><p>原父單版本 {snapshot.data.shipmentRevision}；可退 NT${snapshot.data.remainingMoneyCents===null?"待對帳":formatMoneyCents(snapshot.data.remainingMoneyCents)}；主運費剩餘 NT${snapshot.data.remainingMainMoneyCents===null?"待對帳":formatMoneyCents(snapshot.data.remainingMainMoneyCents)}</p>
    <fieldset disabled={locked||!snapshot.data.approvalAllowed}><legend>批准部分退款（保存後不可修改，不執行退刷）</legend><label>退刷總額 NT$<Input value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>其中主運費 NT$<Input value={main} onChange={e=>setMain(e.target.value)}/></label><label>審核依據／原案件識別<Input value={evidence} onChange={e=>setEvidence(e.target.value)}/></label>
    {snapshot.data.units===null?<p>{snapshot.data.approvalAllowed?"此單未選用運輸保障，請勿填寫無實際依據的終包分配。":"原退款仍待查證，終包分配尚未提供；不推定未選保障，也不猜分配。"}</p>:snapshot.data.units.map(u=><label className="block" key={u.unitId}>原終包 {u.unitId}；本箱剩餘 NT${formatMoneyCents(u.cashCents)}；這次退主運費 NT$<Input aria-label={`終包 ${u.unitId} 退款金額`} value={allocation[u.unitId]??""} onChange={e=>setAllocation(v=>({...v,[u.unitId]:e.target.value}))}/></label>)}<p>逐箱必須明確填金額；不退款的箱填 0。合計須等於主運費，不能平均猜分或跨箱超退。</p>
    <Button onClick={()=>{try{const units=(snapshot.data!.units??[]).map(u=>({unitId:u.unitId,cashCents:parseRefundMoney(allocation[u.unitId]??"")})).filter(u=>u.cashCents>0);const total=parseRefundMoney(amount),primary=parseRefundMoney(main);if(total%100)throw Error("綠界退刷總額須整數元。");void send("APPROVAL",operationKey=>approve.mutateAsync({paymentId:paymentId!,operationKey,expectedShipmentRevision:snapshot.data!.shipmentRevision!,amountMoneyCents:total,mainMoneyCents:primary,evidenceReference:evidence,units}));}catch(e){setMessage(e instanceof Error?e.message:"金額不正確。");}}}>保存這筆部分退款批准</Button></fieldset>
    <h2>原未知退款</h2>{snapshot.data.intents.filter(i=>["UNKNOWN","DISPATCHING"].includes(i.state)).map(i=><section key={i.operationKey}><p>原操作 {i.operationKey}・{i.state}・NT${formatMoneyCents(i.amountMoneyCents)}</p><Button disabled={locked} onClick={()=>void send("QUERY",operationKey=>query.mutateAsync({paymentId:paymentId!,operationKey,refundOperationKey:i.operationKey}))}>向可信商戶查原交易（不退刷、不解除鎖）</Button></section>)}
    {observation&&<section><p>查證收據 {observation.reference}。精確新增原負向關帳紀錄已吻合，不代表持卡人入帳。</p><label><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>我已核對原查證，明確確認退刷動作接受，了解不是銀行入帳</label><Button disabled={locked||!ack} onClick={()=>void send("CONFIRM",operationKey=>confirm.mutateAsync({paymentId:paymentId!,operationKey,refundOperationKey:observation.refundOperationKey,observationReference:observation.reference,acknowledgeNotBankSettlement:true}))}>明確確認原動作接受（同交易記帳）</Button></section>}
    </>}
    <p role="status">{message}</p>{pending&&<section><p>待確認操作 {pending.operationKey}；新操作保持鎖住。</p><Button disabled={busy} onClick={async()=>{setBusy(true);try{const r=await utils.paymentRefundCompletion.adminOperationReceipt.fetch(pending);if(r.state==="UNKNOWN")setMessage("原操作仍未知，不能重送或自行清除。請由金融管理員查原付款。");else await accept(r,pending);}catch(e){setMessage(e instanceof Error?e.message:"結果仍未知。");}finally{setBusy(false);}}}>只讀原操作收據，不重送</Button></section>}
  </main>;
}
export default function AdminPaymentRefundCompletion(){const auth=useAuth();return <AdminDashboardLayout>{auth.user?.role==="admin"?<AdminRefundCompletionContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id}/>:<p>需要目前仍有效的完整管理員，其他職務不能批准金融退款。</p>}</AdminDashboardLayout>;}
