import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { RecoverableSection } from "@/components/RecoverableSection";
import { ReadFreshness } from "@/components/OperationFeedback";
import { failureKind } from "@/lib/operationFeedback";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import type { WishlistItem } from "@shared/mall";
import { twdToCents } from "@shared/mall";
import { MallShell, MallAccountGate, Photo, Notice, panelClass } from "./components";
import { useWMRead } from "./useWMRead";
import { money } from "./helpers";
export function readWishlistEntry(client:ReturnType<typeof trpc.createClient>,productId:number):Promise<WishlistItem|null>{return client.mall.wishlistEntry.query({productId});}
export function mergeWishlistPage(previous:WishlistItem[],incoming:WishlistItem[],first:boolean){return Array.from(new Map((first?incoming:[...previous,...incoming]).map(item=>[item.id,item])).values());}
const unavailable:Record<string,string>={MALL_DISABLED:"商城目前未開放",PRODUCT_UNAVAILABLE:"商品目前停售",WAREHOUSE_UNAVAILABLE:"指定倉目前不可用",SKU_UNAVAILABLE:"原規格已失效",INSUFFICIENT_QUANTITY:"目前售完"};
export function wishlistPrice(item:WishlistItem){if(!item.sku||!item.preferredDeliveryMode)return "請選擇規格／配送查看目前價格";const warehouse=item.preferredDeliveryMode==="WAREHOUSE";const saved=warehouse?item.savedWarehousePrice:item.savedDirectPrice;const current=warehouse?item.sku.warehousePricing.effectivePrice:item.sku.directPricing.effectivePrice;try{if(!item.savedSkuCode||saved===null)return `目前價格 ${money(current)}`;return twdToCents(saved)===twdToCents(current)?`目前價格 ${money(current)}`:`收藏時 ${money(saved)} → 目前 ${money(current)}`;}catch{return "價格待確認";}}
export function WishlistContent(){
 const client=trpc.useUtils().client;const [cursor,setCursor]=useState<number|undefined>();const scope=getWebSession();const scopeKey=JSON.stringify([scope.accountId,scope.epoch]);
 const read=useWMRead(JSON.stringify(["mall.wishlist",cursor??null,20]),()=>client.mall.wishlist.query({limit:20,...(cursor?{cursor}:{})}));
 const [collection,setCollection]=useState<{scopeKey:string;items:WishlistItem[];total:number;confirmed:boolean}>({scopeKey,items:[],total:0,confirmed:false});
 useEffect(()=>{if(read.data&&isCurrentWebSession(scope))setCollection(old=>({scopeKey,items:mergeWishlistPage(old.scopeKey===scopeKey?old.items:[],read.data!.items,cursor===undefined),total:read.data!.total,confirmed:true}));},[read.data,scopeKey,cursor]);
 const visible=collection.scopeKey===scopeKey&&!(read.error&&["forbidden","unauthenticated","not_found"].includes(failureKind(read.error)));const rows=visible?collection.items:[];
 const [notice,setNotice]=useState("");const [unknown,setUnknown]=useState<number|null>(null);const lock=useRef(false);const remove=trpc.mall.removeWishlist.useMutation();
 const refresh=()=>{if(!isCurrentWebSession(scope))return;if(cursor)setCursor(undefined);else void read.reload();};
 const deleteItem=async(id:number)=>{if(lock.current||unknown!==null||!isCurrentWebSession(scope))return;lock.current=true;try{const result=await remove.mutateAsync({id});if(!isCurrentWebSession(scope))return;if(!result.success)throw new Error("未確認");setCollection(old=>({...old,items:old.items.filter(i=>i.id!==id),total:result.removed?Math.max(0,old.total-1):old.total}));setNotice(result.removed?"已移除收藏":"此收藏已不在清單");const updated=await read.reload();if(isCurrentWebSession(scope)&&!updated)setNotice("移除已確認；願望清單暫時無法更新，請只重新讀取。");}catch{if(isCurrentWebSession(scope)){setUnknown(id);setNotice("尚未確認移除結果，請先重新查看願望清單，勿重複送出。");}}finally{lock.current=false;}};
 return <div className="space-y-4"><Notice><UiText id="copy.fe9c45e91f8cb838d64f" fallback={"收藏不保留庫存或鎖定價格，購買時請重新確認。"} /></Notice><Button variant="outline" disabled={read.pending} onClick={refresh}>重新整理願望清單</Button><ReadFreshness showReadTime={false} lastFetchedAt={read.lastFetchedAt} pending={read.pending} failed={!!read.error}/>{notice&&<p role="status">{notice}</p>}<RecoverableSection phase={cursor?"page":collection.confirmed?"refresh":"initial"} hasConfirmedData={visible&&collection.confirmed} failureKind={read.error?failureKind(read.error):null} pending={read.pending} onRetryRead={()=>read.reload()} resourceLabel="願望清單" resetKey={read.key}>{visible&&collection.confirmed&&<><p>共 {collection.total} 個收藏</p>{rows.length===0?<Notice>願望清單還沒有商品。</Notice>:rows.map(item=><article key={item.id} className={`${panelClass} space-y-3`}><Photo url={item.product?.imageUrls[0]??item.sku?.imageUrl} alt={item.product?.name??item.savedProductName} className="h-28 rounded-xl"/><h2 className="font-semibold">{item.product?.name??item.savedProductName}</h2><p>{item.savedSkuLabel??"尚未選擇規格"}・{item.preferredDeliveryMode?(item.preferredDeliveryMode==="WAREHOUSE"?"送至指定倉庫":"直送台灣"):"尚未選擇配送"}</p>{item.unavailableReasons.map(code=><p key={code}>{unavailable[code]??"目前無法購買"}</p>)}<p>{wishlistPrice(item)}</p><div className="flex flex-wrap gap-2">{item.product?.isActive&&<Button asChild variant="outline"><Link href={`/mall/product/${item.productId}?origin=wishlist`}>查看／選擇規格</Link></Button>}<Button variant="outline" disabled={remove.isPending||unknown!==null} onClick={()=>void deleteItem(item.id)}>移除收藏</Button></div></article>)}<Button variant="outline" disabled={read.pending||!read.data?.hasMore||!read.data?.nextCursor} onClick={()=>setCursor(read.data!.nextCursor!)}>載入更多收藏</Button></>}</RecoverableSection></div>;
}
export default function Wishlist(){return <MallShell title="願望清單"><MallAccountGate><WishlistContent/></MallAccountGate></MallShell>;}
