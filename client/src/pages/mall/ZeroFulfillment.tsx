import { UiText } from "@/components/UiText";
import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { getUntypedClient } from "@trpc/client";
import { trpc } from "@/lib/trpc";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import type { MallOrderDTO } from "@shared/mall";
export interface ZeroFulfillmentState {orderId:number;paymentVerified:boolean;fulfillmentAllowed:boolean;taxState:"ZERO_FINANCE_REQUIRED"|"BLOCKED";message:string;operationId?:string;invoiceId?:number}
export function zeroPaymentCandidate(order: MallOrderDTO) {
  return order.paymentStatus === "APPROVED" && order.payments.some(p => p.purpose === "BASE" && p.status === "APPROVED" && /^(?:0|0\.00)$/.test(p.amount));
}
export function useMallZeroFulfillment(order: MallOrderDTO, management = false) {
  const scope = useRef(getWebSession()).current, utils = trpc.useUtils();
  const query=useQuery({queryKey:[["mall","order","zeroFulfillment"],management,order.id,order.updatedAt,scope],enabled:zeroPaymentCandidate(order),retry:false,staleTime:0,
    queryFn:async()=>{if(!isCurrentWebSession(scope))throw Error("SESSION_CHANGED");const state=await getUntypedClient(utils.client).query(`mallZeroFulfillment.${management?"adminState":"state"}`,{orderId:order.id}) as ZeroFulfillmentState;if(!isCurrentWebSession(scope)||state.orderId!==order.id)throw Error("SESSION_CHANGED");return state;}});
  return isCurrentWebSession(scope) && zeroPaymentCandidate(order) && !query.isError && !query.isFetching ? query : {...query,data:undefined,isError:query.isError || !isCurrentWebSession(scope)};
}
export function ZeroFulfillmentNotice({state,loading=false,error=false}:{state?:ZeroFulfillmentState;loading?:boolean;error?:boolean}) {
  return <section className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-4" aria-label="零應付與財務履約狀態"><h3 className="font-semibold">零應付付款／履約核對</h3>{loading?<p role="status"><UiText id="copy.c104d6644ec281eeded2" fallback={"核對原扣抵收據與零票財務待辦…"} /></p>:error||!state?<p role="alert"><UiText id="copy.9c5cb7b5f3d3b24335da" fallback={"核對暫時無法取得，請只更新原訂單；不據此開放履約。"} /></p>:<><p role="status" className="font-medium">{state.fulfillmentAllowed?"付款已完成・可依原權限安排履約":"尚未取得受控履約資格"}</p><p className="text-sm leading-6">{state.message}</p>{state.taxState==="ZERO_FINANCE_REQUIRED"&&<p className="text-sm"><UiText id="copy.50575400f7627c58b9ed" fallback={"稅務待辦：FINANCE_REQUIRED。未開立、未作廢，無須再轉帳；不派送外部零元收款或零元電子發票。"} /></p>}</>}</section>;
}
