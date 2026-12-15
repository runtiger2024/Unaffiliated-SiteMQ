import { formatMoneyCents } from "@/lib/money";
import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import type { MallReturnDTO } from "@shared/mall";
const labels: Record<string,string> = {DISPATCHING:"已保留首次派送，等待查核",UNKNOWN:"結果未知，只可查原退款",SETTLED:"金流證據已保存，待本地原子完成",COMPLETED:"原退款與原折抵退回完成"};
const amount=(s:string)=>`NT$${formatMoneyCents(s)}`;
export function MallOriginalRefundStatus({orderId,paymentId,returns=[],refresh}:{orderId:number;paymentId:number;returns?:MallReturnDTO[];refresh?:()=>Promise<void>}) {
  const scope=useRef(getWebSession()).current,lock=useRef(false); const [message,setMessage]=useState(""); const [busy,setBusy]=useState(false);const [reason,setReason]=useState(""); const [attempted,setAttempted]=useState(false);
  const client=trpc.useUtils().client;const query=trpc.mallAdmin.refundOriginalStatus.useQuery({orderId,paymentId},{retry:false}); const refund=query.data?.refund;
  const ret=returns.find(r=>["APPROVED","RECEIVED"].includes(r.status));
  async function run(kind:"dispatch"|"check") {
    if(lock.current||busy||!isCurrentWebSession(scope))return;
    if(kind === "dispatch" && (!ret||!query.data||refund||attempted||!reason.trim()||!query.data.dispatchAllowed))return;
    if(kind === "dispatch" && !window.confirm(`確認退貨 #${ret!.id}，依原商家／TradeNo 退回全部含費實收 ${amount(query.data!.amountCents)}？未知結果只查原款，不能換 key 重送。`))return;
    lock.current=true;setBusy(true);
    try {
      let result;
      if(kind === "dispatch") {
        setAttempted(true);
        // Deterministic identity survives page reload and another authorized reviewer.
        const operationKey=`mall_original_return_${orderId}_${paymentId}_${ret!.id}`;
        result=await client.mallAdmin.refundOriginal.mutate({orderId,paymentId,returnId:ret!.id,operationKey,expectedRevision:query.data!.expectedRevision,reason:reason.trim()});
      } else {
        if(!refund)return;
        result=await client.mallAdmin.refundOriginalReceipt.mutate({orderId,paymentId,returnId:refund.returnId,operationKey:refund.operationKey});
      }
      if(!isCurrentWebSession(scope))return;
      setMessage(result.state === "COMPLETED" ? "原含費實付已確認退款，付款／退單與原錢包小豬幣已同交易完成。" : result.state === "SETTLED" ? "金流退款證據已保存。只重試本地完成，不再派送金流。" : "原退款結果尚未確認；請保留原操作編號，只查原退款，不可再派送。");
      await query.refetch();await refresh?.();
    } catch {if(isCurrentWebSession(scope)){setMessage("尚未確認操作結果；請重新讀取原退款。查不到不代表未送出，請勿換 key 或重送。");await query.refetch();}}
    finally {lock.current=false;if(isCurrentWebSession(scope))setBusy(false);}
  }
  if(!isCurrentWebSession(scope))return null;
  if(query.error)return <section className="rounded-xl border p-4"><p>本款非原線上付款，或無目前有效的完整財務權限；銀行款維持原人工財務鏈，本頁不代造退款證據。</p></section>;
  if(!query.data)return <p role="status">核對原退款狀態…</p>;
  return <section className="space-y-3 rounded-xl border p-4" aria-label="原金流退款處理"><h4>原金流全額退款</h4><p>原渠道 {query.data.gateway}｜含費實付 {amount(query.data.amountCents)}｜{refund ? labels[refund.state] : "尚無退款意圖"}</p>{query.data.dispatchReason && <p>{query.data.dispatchReason}</p>}{refund && <><p className="break-all">固定原操作：{refund.operationKey}</p>{refund.state !== "COMPLETED" && <Button disabled={busy} onClick={()=>void run("check")}>{refund.state === "SETTLED" ? "完成本地退單與原折抵" : "查核原退款結果（不重送）"}</Button>}</>}{!refund && ret && query.data.dispatchAllowed && !attempted && <><p>須已核准、全部出貨商品實收、無多付款／部分退款，發票 NONE 或有真作廢證據，伺服器將再次核對。</p><label>全額退款原因<Textarea value={reason} maxLength={2000} disabled={busy} onChange={e=>setReason(e.target.value)}/></label><Button disabled={busy||!reason.trim()} onClick={()=>void run("dispatch")}>核對並首次派送原全額退款</Button></>}{!refund && !ret && <p>先核准退貨並登記實收；本卡不會自行建立退貨單。</p>}{attempted && !refund && <p>本次曾嘗試送出，請只重新讀取原狀態，勿再派送。</p>}<Button variant="outline" disabled={busy} onClick={()=>{if(isCurrentWebSession(scope))void query.refetch();}}>重新讀取原退款狀態</Button>{message && <p role="status">{message}</p>}</section>;
}
