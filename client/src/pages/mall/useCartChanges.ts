import { useEffect, useRef, useState } from "react";
import { twdToCents, type MallCartDTO, type MallCartItemDTO } from "@shared/mall";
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
