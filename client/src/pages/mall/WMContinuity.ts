import { getWebSession, isCurrentWebSession, registerWebSessionCleaner, type WebSession } from "@/lib/v402W0/session";
import type { DeliveryMode } from "@shared/mall";
export interface ShoppingContext { scope:WebSession;productId:number;skuId:number|null;deliveryMode:DeliveryMode;quantity:string;cartItemId?:number;returnTarget:"cart"|"wishlist"|"product" }
let context:ShoppingContext|null=null;
registerWebSessionCleaner(()=>{context=null;});
export function saveShoppingContext(value:Omit<ShoppingContext,"scope">){context={...value,scope:getWebSession()};}
export function loadShoppingContext(productId:number){return context&&context.productId===productId&&isCurrentWebSession(context.scope)?{...context}:null;}
