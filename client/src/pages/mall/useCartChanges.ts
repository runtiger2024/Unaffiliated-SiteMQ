import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { twdToCents, cartOperationIdentitySchema, matchesCartOperationReceipt, type MallCartOperationIdentity, type MallCartDTO, type MallCartItemDTO } from "@shared/mall";
import { matchesV414OperationRejection } from "@shared/v414OperationRejection";
import { getWebSession, subscribeWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { saveOperationIndex, clearDirectReceiptIndex, OPERATION_INDEX_KEY } from "@/lib/operationFeedback";
import { parseReceiptIndex, readDirectReceipt, sameReceiptLookup, type ReceiptReader } from "@/lib/v402W0/receiptLookup";
export interface CartChange { itemId:number; name:string; label:string; before:string; after:string; requiresAction:boolean }
const text=(v:unknown)=>v === null || v === undefined || v === "" ? "未提供" : String(v);
const amount=(v:string)=>{try{return String(twdToCents(v));}catch{return null;}};
export function diffCart(previous:MallCartDTO,current:MallCartDTO):CartChange[] {
  const result:CartChange[]=[];
  for(const before of previous.items){
    const after=current.items.find(i=>i.id===before.id);
    const add=(label:string,a:unknown,b:unknown,action=false)=>{if(a!==b)result.push({itemId:before.id,name:before.product.name,label,before:text(a),after:text(b),requiresAction:action});};
    if(!after){add("購物車品項","先前已查看","已不在購物車");continue;}
    if(before.productId!==after.productId || before.skuId!==after.skuId){add("規格",`${before.sku.color}／${before.sku.size}／${before.sku.style}`,`${after.sku.color}／${after.sku.size}／${after.sku.style}`);continue;}
    if(amount(before.currentPrice)!==amount(after.currentPrice))add("採用單價",amount(before.currentPrice)===null?null:before.currentPrice,amount(after.currentPrice)===null?null:after.currentPrice);
    for(const [key,label] of [["warehousePrice","送倉售價"],["directPrice","直送售價"]] as const) if(amount(before.sku[key])!==amount(after.sku[key]))add(label,before.sku[key],after.sku[key]);
    add("可售數量",before.sku.availableQuantity,after.sku.availableQuantity,after.quantity>after.sku.availableQuantity);
    add("選購數量",before.quantity,after.quantity);
    add("配送方式",before.deliveryMode==="WAREHOUSE"?"送至指定倉庫":"直送台灣",after.deliveryMode==="WAREHOUSE"?"送至指定倉庫":"直送台灣");
    if(before.warehouse.id!==after.warehouse.id)add("指定倉",before.warehouse.name,after.warehouse.name);
    add("備貨方式",before.sku.saleMode==="IN_STOCK"?"現貨":"預購",after.sku.saleMode==="IN_STOCK"?"現貨":"預購");
    add("商品備貨天數",before.sku.leadTimeDays,after.sku.leadTimeDays);
    if(before.sku.batchKey!==after.sku.batchKey)add("備貨安排","先前安排","安排已更新");
    add("可售狀態",before.available?"可選購":"需調整",after.available?"可選購":"需調整",!after.available);
  }
  return result;
}
export function expectedCartLine(item:MallCartItemDTO){return {skuId:item.skuId,quantity:item.quantity,deliveryMode:item.deliveryMode,selected:item.selected,updatedAt:item.updatedAt};}
/** Compare only confirmed successful same-account/same-exact-query responses in memory. */
export function useCartChanges(scopeKey:string,cart:MallCartDTO|undefined){
  const baseline=useRef<{key:string;cart:MallCartDTO}|null>(null);
  const [view,setView]=useState<{key:string;changes:CartChange[]}>({key:scopeKey,changes:[]});
  useEffect(()=>{if(!cart)return;if(baseline.current?.key!==scopeKey){baseline.current={key:scopeKey,cart};setView({key:scopeKey,changes:[]});return;}setView({key:scopeKey,changes:diffCart(baseline.current.cart,cart)});},[scopeKey,cart]);
  useEffect(()=>()=>{baseline.current=null;},[]);
  return {changes:view.key===scopeKey?view.changes:[],acknowledgeViewed:()=>{if(cart){baseline.current={key:scopeKey,cart};setView({key:scopeKey,changes:[]});}}};
}

// Same lookup-only durable namespace as Product. No payload, TTL, tokens or invoice data.
const pendingKey = (actorId:number) => `runpiggy_v414_cart_pending:${actorId}`;
const lookup = ({actorId:_actorId,...value}:MallCartOperationIdentity) => value;
const same = (a:MallCartOperationIdentity,b:MallCartOperationIdentity) => a.actorId===b.actorId && sameReceiptLookup(lookup(a),lookup(b));
const listeners = new Set<()=>void>();
const signal = () => listeners.forEach(fn=>fn());
/** Consult every cart entry, not only the latest entry of each kind. Contradictions fail closed. */
export function readPendingCartOperation(actorId:number):MallCartOperationIdentity|null {
  const raw=window.localStorage.getItem(pendingKey(actorId));
  let pending=raw===null?null:cartOperationIdentitySchema.parse(JSON.parse(raw));
  if(pending && pending.actorId!==actorId)throw new Error("原操作帳號不一致");
  const rows=parseReceiptIndex(sessionStorage.getItem(OPERATION_INDEX_KEY),actorId,Date.now());
  for(const row of rows){
    if(!row.lookup.kind.startsWith("mall_cart_"))continue;
    const original=cartOperationIdentitySchema.parse({...row.lookup,actorId});
    if(pending && !same(pending,original))throw new Error("多筆原購物車操作尚待核對");
    pending=original;
  }
  if(pending){
    window.localStorage.setItem(pendingKey(actorId),JSON.stringify(pending));
    const saved=cartOperationIdentitySchema.parse(JSON.parse(window.localStorage.getItem(pendingKey(actorId))!));
    if(!same(saved,pending))throw new Error("原操作無法安全保存");
  }
  return pending;
}
function clearPending(identity:MallCartOperationIdentity){
  const old=readPendingCartOperation(identity.actorId);
  if(!old || !same(old,identity) || !clearDirectReceiptIndex(identity.actorId,lookup(identity)))return false;
  // A failed shared readback or local cleanup retains the durable lock.
  const rows=parseReceiptIndex(sessionStorage.getItem(OPERATION_INDEX_KEY),identity.actorId,Date.now());
  if(rows.some(row=>row.lookup.kind.startsWith("mall_cart_")))return false;
  window.localStorage.removeItem(pendingKey(identity.actorId));
  return window.localStorage.getItem(pendingKey(identity.actorId))===null;
}
/** All writers must call prepare immediately before POST. Receipt recovery is manual GET only. */
export function useCartOperationGate(){
  const scope=useSyncExternalStore(subscribeWebSession,getWebSession,getWebSession);
  const [state,setState]=useState<{epoch:number;pending:MallCartOperationIdentity|null;error:boolean;hold:boolean;message:string}>({epoch:-1,pending:null,error:false,hold:false,message:""});
  const alive=useRef(true), flight=useRef(false);
  const current=()=>alive.current && isCurrentWebSession(scope);
  const publish=(pending:MallCartOperationIdentity|null,error=false,hold=false,message="")=>{if(current())setState({epoch:scope.epoch,pending,error,hold,message});};
  const refresh=()=>{if(!current()||!scope.accountId)return;try{const pending=readPendingCartOperation(scope.accountId);setState(old=>({epoch:scope.epoch,pending,error:false,hold:old.epoch===scope.epoch&&old.hold,message:old.epoch===scope.epoch?old.message:""}));}catch{publish(null,true,true,"上次購物車變更紀錄暫時無法讀取，請勿修改或結帳。");}};
  useEffect(()=>{
    alive.current=true;flight.current=false;refresh();listeners.add(refresh);window.addEventListener("storage",refresh);
    return()=>{alive.current=false;listeners.delete(refresh);window.removeEventListener("storage",refresh);};
  },[scope.accountId,scope.epoch]);
  const blocked=state.epoch!==scope.epoch||!scope.accountId||state.error||state.hold||!!state.pending;
  const canWrite=()=>{if(!current()||blocked||flight.current||!scope.accountId)return false;try{if(readPendingCartOperation(scope.accountId)){refresh();return false;}return true;}catch{publish(null,true,true,"上次購物車變更紀錄暫時無法讀取，請勿重複送出。");return false;}};
  const prepare=(kind:"mall_cart_update"|"mall_cart_remove",subjectId:number)=>{
    if(!canWrite())return null;
    try{
      const identity=cartOperationIdentitySchema.parse({actorId:scope.accountId,kind,subjectId,action:"COMMITTED",key:`v414_${kind==="mall_cart_update"?"update":"remove"}_${subjectId}_${crypto.randomUUID()}`});
      window.localStorage.setItem(pendingKey(identity.actorId),JSON.stringify(identity));
      if(!same(readPendingCartOperation(identity.actorId)!,identity))throw new Error("保存失敗");
      publish(identity);
      if(!saveOperationIndex(identity.actorId,lookup(identity)))throw new Error("共用索引保存失敗");
      const rows=parseReceiptIndex(sessionStorage.getItem(OPERATION_INDEX_KEY),identity.actorId,Date.now());
      if(!rows.some(row=>row.lookup.kind.startsWith("mall_cart_") && sameReceiptLookup(row.lookup as ReturnType<typeof lookup>,lookup(identity))))throw new Error("共用索引讀回失敗");
      if(!current())return null;
      signal();return identity;
    }catch{publish(null,true,true,"無法安全保存原操作，尚未送出；請只查看購物車。");signal();return null;}
  };
  const complete=(identity:MallCartOperationIdentity,result:unknown)=>{
    if(!current()||!matchesCartOperationReceipt(result,identity))return false;
    try{if(!clearPending(identity))throw new Error("原紀錄未清理");publish(null);signal();return true;}catch{publish(identity,true,true,"上次購物車變更已確認，但查詢紀錄暫時無法更新，請勿重複修改。");return false;}
  };
  const fail=(identity:MallCartOperationIdentity,error:unknown)=>{
    if(!current())return;
    const rejection=(error as {data?:{operationRejection?:unknown}})?.data?.operationRejection;
    if(matchesV414OperationRejection(rejection,identity)){
      try{if(!clearPending(identity))throw new Error("清理失敗");publish(null,false,true,"此操作已確認未寫入；請重新讀取並人工確認，不會自動重送。");signal();return;}catch{/* Retain exact original pointer. */}
    }
    publish(identity,false,true,"原購物車操作結果尚未確認；查無或目前內容不代表未送出，請勿修改或結帳。");signal();
  };
  const confirm=async(read:ReceiptReader)=>{
    if(!current()||flight.current||!scope.accountId)return;
    let original:MallCartOperationIdentity|null;
    try{original=readPendingCartOperation(scope.accountId);}catch{refresh();return;}
    if(!original)return;
    flight.current=true;
    try{
      const result=await readDirectReceipt(lookup(original),original.actorId,request=>{if(!current())throw new Error("帳號範圍已變更");return read(request);});
      if(!current())return;
      if(result.state!=="confirmed"||!matchesCartOperationReceipt(result.operation,original)){publish(original,false,true,"尚未確認原操作；請保留原紀錄，勿重複修改或結帳。");return;}
      if(complete(original,result.operation))publish(null,false,true,"原操作已確認；請重新讀取購物車並人工核對，再繼續操作。");
    }catch{if(current())publish(original,false,true,"暫時無法核對原操作；保留原紀錄，請勿重複修改。");}
    finally{flight.current=false;}
  };
  const acknowledgeFreshRead=()=>{if(!current()||!scope.accountId)return;try{const pending=readPendingCartOperation(scope.accountId);if(!pending)publish(null);else refresh();}catch{refresh();}};
  return {scope,blocked,pending:state.epoch===scope.epoch?state.pending:null,message:state.epoch===scope.epoch?state.message:"",canWrite,prepare,complete,fail,confirm,acknowledgeFreshRead};
}
