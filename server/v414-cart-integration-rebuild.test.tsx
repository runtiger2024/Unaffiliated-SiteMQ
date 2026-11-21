import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MallCartDTO, MallProductDTO } from "../shared/mall";
const io=vi.hoisted(()=>({actor:10,user:null as any,cart:null as any,profile:null as any,profileError:null as any,update:vi.fn(),remove:vi.fn(),checkout:vi.fn(),read:vi.fn(),refetch:vi.fn(),navigate:vi.fn(),setData:vi.fn(),invalidate:vi.fn(),toast:vi.fn()}));
vi.mock("@/_core/hooks/useAuth",()=>({useAuth:()=>({user:io.user,loading:false,error:null})}));
vi.mock("wouter",()=>({useSearch:()=>"",useLocation:()=>["/mall/cart",io.navigate],Link:({href,children,...p}:any)=><a href={href} {...p}>{children}</a>}));
vi.mock("@/lib/trpc",()=>({trpc:{useUtils:()=>({client:{operationResults:{get:{query:io.read}}},mall:{cart:{setData:io.setData,invalidate:io.invalidate},orders:{invalidate:io.invalidate}}}),auth:{invoiceEmailProfile:{useQuery:()=>({data:io.profile,error:io.profileError})}},mall:{config:{useQuery:()=>({data:{enabled:true},isLoading:false,refetch:async()=>({data:{enabled:true}})})},cart:{useQuery:()=>({data:io.cart,dataUpdatedAt:1,isLoading:false,isFetching:false,error:null,refetch:io.refetch})},product:{useQuery:()=>({data:null,isLoading:false,error:null})},updateCart:{useMutation:()=>({isPending:false,mutateAsync:io.update})},removeCart:{useMutation:()=>({isPending:false,mutateAsync:io.remove})},checkout:{useMutation:()=>({isPending:false,mutateAsync:io.checkout})}}}}));
vi.mock("../client/src/pages/mall/v397",()=>({Price:({amount}:any)=><span>{amount}</span>,skuPricing:()=>null}));
vi.mock("@/components/ui/button",()=>({Button:({children,asChild,variant,...p}:any)=>asChild?<>{children}</>:<button {...p}>{children}</button>}));
vi.mock("@/components/ui/input",()=>({Input:(p:any)=><input {...p}/>}));
vi.mock("@/components/ui/textarea",()=>({Textarea:(p:any)=><textarea {...p}/>}));
vi.mock("@/components/ui/label",()=>({Label:({children,...p}:any)=><label {...p}>{children}</label>}));
vi.mock("@/components/OperationFeedback",()=>({ReadFreshness:()=>null,OperationFeedback:({state}:any)=><p>{state}</p>}));
vi.mock("sonner",()=>({toast:{success:io.toast,error:io.toast}}));
import { CartContent } from "../client/src/pages/mall/Cart";
import { CheckoutContent } from "../client/src/pages/mall/Checkout";
import { readPendingCartOperation, useCartChanges } from "../client/src/pages/mall/useCartChanges";
import { cartOperationIdentity } from "./services/v414CartOperationReceipt";
import { resetWebSession } from "../client/src/lib/v402W0/session";
import { saveOperationIndex, OPERATION_INDEX_KEY } from "../client/src/lib/operationFeedback";
// Actual Cart/Checkout/CartLine/UnavailableItems and hooks, real ReactDOM, inert host. Not browser/HTTP.
class HostNode extends EventTarget {
 parentNode:HostNode|null=null;childNodes:HostNode[]=[];ownerDocument!:HostDocument;
 constructor(public nodeType:number,public nodeName:string,public nodeValue:string|null=null){super();}
 appendChild(n:HostNode){n.parentNode?.removeChild(n);this.childNodes.push(n);n.parentNode=this;return n;}
 insertBefore(n:HostNode,b:HostNode|null){if(!b)return this.appendChild(n);n.parentNode?.removeChild(n);this.childNodes.splice(this.childNodes.indexOf(b),0,n);n.parentNode=this;return n;}
 removeChild(n:HostNode){this.childNodes.splice(this.childNodes.indexOf(n),1);n.parentNode=null;return n;}
 get firstChild():HostNode|null{return this.childNodes[0]??null;}get lastChild():HostNode|null{return this.childNodes.at(-1)??null;}get nextSibling():HostNode|null{return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this)+1]??null;}
 get textContent():string{return this.nodeType===3?this.nodeValue??"":this.childNodes.map(n=>n.textContent).join("");}set textContent(v:string){this.childNodes=[];if(v){const n=new HostNode(3,"#text",v);n.ownerDocument=this.ownerDocument;this.appendChild(n);}}
 contains(n:HostNode):boolean{return n===this||this.childNodes.some(c=>c.contains(n));}
}
class HostElement extends HostNode {
 attributes=new Map<string,string>();style={setProperty(){}};value="";checked=false;disabled=false;multiple=false;type="";namespaceURI="http://www.w3.org/1999/xhtml";
 constructor(public tagName:string){super(1,tagName.toUpperCase());this.tagName=tagName.toUpperCase();}setAttribute(k:string,v:string){this.attributes.set(k,String(v));}getAttribute(k:string){return this.attributes.get(k)??null;}removeAttribute(k:string){this.attributes.delete(k);}focus(){}get options(){return this.childNodes.filter(n=>n instanceof HostElement&&n.tagName==="OPTION");}
}
class HostDocument extends HostNode {
 documentElement:HostElement;body:HostElement;activeElement:HostElement;defaultView:any;
 constructor(){super(9,"#document");this.ownerDocument=this;this.documentElement=this.createElement("html");this.body=this.createElement("body");this.activeElement=this.body;}
 createElement(name:string){const e=new HostElement(name);e.ownerDocument=this;return e;}createElementNS(_n:string,name:string){return this.createElement(name);}createTextNode(v:string){const n=new HostNode(3,"#text",v);n.ownerDocument=this;return n;}
}
class Store {rows=new Map<string,string>();fail=false;getItem(k:string){if(this.fail)throw new Error("STORAGE_FAILURE");return this.rows.get(k)??null;}setItem(k:string,v:string){if(this.fail)throw new Error("STORAGE_FAILURE");this.rows.set(k,v);}removeItem(k:string){if(this.fail)throw new Error("STORAGE_FAILURE");this.rows.delete(k);}}
let root:Root,container:HostElement,store:Store;
const product:MallProductDTO={id:1,name:"隔離商品",description:"",imageUrls:[],warehouseId:2,warehouse:{id:2,code:"QA",name:"隔離倉",recipient:"QA",phone:"0",postalCode:"0",address:"QA",isDefault:false},isActive:true,sortOrder:1,createdAt:"2026-11-20T00:00:00Z",updatedAt:"2026-11-20T00:00:00Z",skus:[{id:11,productId:1,skuCode:"QA",color:"黃",size:"M",style:"",imageUrl:null,warehousePrice:"100.00",directPrice:"150.00",saleMode:"IN_STOCK",availableQuantity:20,leadTimeDays:null,batchKey:"",isActive:true}]};
function fixture(selected=true):MallCartDTO{return {items:[{id:1,productId:1,skuId:11,product,sku:product.skus[0],warehouse:product.warehouse,quantity:2,deliveryMode:"WAREHOUSE",selected,available:true,unavailableReason:null,currentPrice:"100.00",lineTotal:"200.00",updatedAt:"2026-11-20T00:00:00Z"}],subtotal:"200.00",currency:"TWD"};}
const receipt=(input:any,kind="mall_cart_update",id=input.id??input.ids?.[0])=>({...cartOperationIdentity(io.actor,kind as any,id,input.operationKey),state:"confirmed",resourceType:"mall_cart",resourceIds:[id],confirmedAt:"2026-11-20T00:00:00Z"});
function nodes(n:HostNode=container):HostElement[]{return [...(n instanceof HostElement && n!==container?[n]:[]),...n.childNodes.flatMap(c=>nodes(c))];}
function props(e:HostElement):any{const k=Object.keys(e).find(k=>k.startsWith("__reactProps$"));if(!k)throw new Error("NO_REACT_PROPS");return (e as any)[k];}
function button(text:string){const e=nodes().find(e=>e.tagName==="BUTTON"&&e.textContent===text);if(!e)throw new Error(`NO_BUTTON:${text}`);return e;}
async function click(text:string,force=false){const e=button(text);if(!force&&props(e).disabled)throw new Error("DISABLED");await act(async()=>{props(e).onClick({currentTarget:e});});}
async function mount(view="cart"){await act(async()=>root.render(view==="cart"?<CartContent/>:<CheckoutContent/>));}
async function remount(view="cart"){await act(async()=>root.unmount());container=container.ownerDocument.createElement("div");root=createRoot(container as any);await mount(view);}
const input=(id:string)=>nodes().find(e=>props(e).id===id)!;
async function change(id:string,value:string){await act(async()=>props(input(id)).onChange({target:{value}}));}
async function submit(){await act(async()=>props(nodes().find(e=>e.tagName==="FORM")!).onSubmit({preventDefault(){}}));}
async function review(){await act(async()=>props(nodes().find(e=>e.tagName==="INPUT"&&props(e).type==="checkbox"&&"checked" in props(e))!).onChange({target:{checked:true}}));}
beforeEach(async()=>{
 vi.clearAllMocks();io.actor=10;io.user={id:10,name:"QA",memberNo:"QA10",email:"login@example.test",invoiceEmail:"invoice@example.test"};io.cart=fixture();io.profile={id:10,invoiceEmail:"invoice@example.test",effectiveInvoiceEmail:"invoice@example.test"};io.profileError=null;
 vi.stubGlobal("sessionStorage",new Store());await resetWebSession(10);store=new Store();const d=new HostDocument();const w={document:d,sessionStorage,localStorage:store,crypto,innerWidth:600,Node:HostNode,Element:HostElement,HTMLElement:HostElement,HTMLIFrameElement:class extends HostElement{},confirm:()=>true,setTimeout,clearTimeout,addEventListener(){},removeEventListener(){}};d.defaultView=w;
 vi.stubGlobal("window",w);vi.stubGlobal("document",d);vi.stubGlobal("HTMLElement",HostElement);vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);container=d.createElement("div");root=createRoot(container as any);
 io.update.mockImplementation(async input=>({...io.cart,operation:receipt(input)}));io.remove.mockImplementation(async input=>({...io.cart,operation:receipt(input,"mall_cart_remove")}));io.setData.mockImplementation((_q,data)=>{io.cart=data;});io.refetch.mockImplementation(async()=>({data:io.cart}));io.read.mockResolvedValue({state:"unconfirmed"});io.checkout.mockRejectedValue(new Error("CHECKOUT_TIMEOUT"));io.invalidate.mockResolvedValue(undefined);
});
afterEach(async()=>{await act(async()=>root.unmount());vi.unstubAllGlobals();});
describe("V414 actual Cart and Checkout inert ReactDOM integration",()=>{
 it("CartLine selection update persists full actor/subject/key before dispatch and preserves expected CAS",async()=>{
  io.update.mockImplementation(async p=>{const pending=readPendingCartOperation(10)!;expect(p.operationKey).toBe(pending.key);expect(pending.kind).toBe("mall_cart_update");expect(pending.subjectId).toBe(1);expect(JSON.stringify(store.rows)).not.toContain("invoice");expect(p.expectedLine.quantity).toBe(2);expect(p.expectedLine.updatedAt).toBe(io.cart.items[0].updatedAt);return {...io.cart,operation:receipt(p)};});
  await mount();const checkbox=nodes().find(e=>e.tagName==="INPUT"&&props(e).type==="checkbox")!;await act(async()=>props(checkbox).onChange({target:{checked:false}}));expect(io.update).toHaveBeenCalledTimes(1);expect(readPendingCartOperation(10)).toBeNull();
 });
 it("successful batch remove gives every original line its own receipt and key",async()=>{io.cart.items.push({...io.cart.items[0],id:2});await mount();await click("移除勾選商品");expect(io.remove).toHaveBeenCalledTimes(2);expect(io.remove.mock.calls.map(c=>c[0].ids)).toEqual([[1],[2]]);expect(io.remove.mock.calls[0][0].operationKey).not.toBe(io.remove.mock.calls[1][0].operationKey);expect(readPendingCartOperation(10)).toBeNull();});
 it("shared-index set failure leaves durable pointer, sends zero POST, and shows a read-only exit",async()=>{await mount();vi.spyOn(sessionStorage,"setItem").mockImplementation(()=>{throw new Error("INDEX_SET_FAILURE");});await click("移除勾選商品");expect(io.remove).not.toHaveBeenCalled();expect(store.getItem("runpiggy_v414_cart_pending:10")).not.toBeNull();expect(container.textContent).toContain("查看訂單紀錄");});
 it("cleared session index cannot unlock durable Cart timeout on cold remount",async()=>{io.remove.mockRejectedValue(new Error("TIMEOUT"));await mount();await click("移除勾選商品");const original=readPendingCartOperation(10)!;sessionStorage.removeItem(OPERATION_INDEX_KEY);await remount();await click("移除勾選商品",true);expect(io.remove).toHaveBeenCalledTimes(1);expect(readPendingCartOperation(10)).toEqual(original);});
 it("original cart timeout appearing during fresh checkout reads blocks final checkout POST",async()=>{await mount("checkout");await review();io.refetch.mockImplementation(async()=>{const original=cartOperationIdentity(10,"mall_cart_remove",1,"v414_remove_1_during_checkout");store.setItem("runpiggy_v414_cart_pending:10",JSON.stringify(original));return {data:io.cart};});await submit();expect(io.checkout).not.toHaveBeenCalled();expect(readPendingCartOperation(10)?.key).toBe("v414_remove_1_during_checkout");});
 it("batch remove is one original line per key; first timeout stops later writes",async()=>{
  io.cart.items.push({...io.cart.items[0],id:2});io.remove.mockRejectedValue(new Error("TIMEOUT"));await mount();await click("移除勾選商品");expect(io.remove).toHaveBeenCalledTimes(1);expect(io.remove.mock.calls[0][0].ids).toEqual([1]);expect(readPendingCartOperation(10)?.kind).toBe("mall_cart_remove");await click("全選可售商品",true);expect(io.update).not.toHaveBeenCalled();expect(nodes().some(e=>props(e).href==="/mall/checkout")).toBe(false);
 });
 it("cold generic409 or 404 never unlocks original remove; only exact manual GET and human fresh read allow continuation",async()=>{
  io.remove.mockRejectedValue({data:{code:"CONFLICT"}});await mount();await click("移除勾選商品");const pending=readPendingCartOperation(10)!;await remount();expect(io.remove).toHaveBeenCalledTimes(1);await click("重新讀取並人工確認");expect(readPendingCartOperation(10)).toEqual(pending);await click("查看上次購物車變更結果");expect(io.read).toHaveBeenCalledWith({kind:pending.kind,subjectId:1,key:pending.key});expect(readPendingCartOperation(10)).toEqual(pending);
  io.read.mockResolvedValue({...pending,state:"confirmed",resourceType:"mall_cart",resourceIds:[1],confirmedAt:"2026-11-20T00:00:00Z"});await click("查看上次購物車變更結果");expect(readPendingCartOperation(10)).toBeNull();expect(nodes().some(e=>props(e).href==="/mall/checkout")).toBe(false);await click("重新讀取並人工確認");expect(nodes().some(e=>props(e).href==="/mall/checkout")).toBe(true);expect(io.remove).toHaveBeenCalledTimes(1);
 });
 it("foreign actor/subject/key/type or generic confirmed DTO cannot clear pending",async()=>{
  io.remove.mockRejectedValue(new Error("TIMEOUT"));await mount();await click("移除勾選商品");const pending=readPendingCartOperation(10)!;
  for(const result of [{state:"confirmed",resourceIds:[1]}, {...pending,state:"confirmed",resourceType:"mall_cart",resourceIds:[1],confirmedAt:"2026-11-20T00:00:00Z",actorId:20},{...pending,state:"confirmed",resourceType:"mall_order",resourceIds:[1],confirmedAt:"2026-11-20T00:00:00Z"}]){io.read.mockResolvedValue(result);await click("查看上次購物車變更結果");expect(readPendingCartOperation(10)).toEqual(pending);}
 });
 it("storage failure sends zero update/remove/checkout",async()=>{store.fail=true;await mount();await click("移除勾選商品",true);await click("全選可售商品",true);expect(io.update).not.toHaveBeenCalled();expect(io.remove).not.toHaveBeenCalled();await remount("checkout");expect(container.textContent).toContain("上次購物車變更尚待確認");expect(io.checkout).not.toHaveBeenCalled();});
 it("malformed and multiple shared pending operations are globally blocking",async()=>{
  sessionStorage.setItem(OPERATION_INDEX_KEY,"malformed");await mount();await click("移除勾選商品",true);expect(io.remove).not.toHaveBeenCalled();
  sessionStorage.removeItem(OPERATION_INDEX_KEY);const a=cartOperationIdentity(10,"mall_cart_update",1,"v414_update_1_original");const b=cartOperationIdentity(10,"mall_cart_remove",2,"v414_remove_2_other");const {actorId:aa,...al}=a,{actorId:bb,...bl}=b;saveOperationIndex(aa,al);saveOperationIndex(bb,bl);await remount();await click("移除勾選商品",true);expect(io.remove).not.toHaveBeenCalled();
 });
 it("expired Product add pointer blocks Cart and empty-cart Checkout without any POST recovery",async()=>{
  const original=cartOperationIdentity(10,"mall_cart_add",11,"v414_add_11_product_original");const {actorId,...lookup}=original;sessionStorage.setItem(OPERATION_INDEX_KEY,JSON.stringify({accountId:actorId,lookup,expiresAt:Date.now()-86400000}));io.cart.items=[];await mount();expect(container.textContent).toContain("查看上次購物車變更結果");expect(readPendingCartOperation(10)).toEqual(original);await remount("checkout");expect(container.textContent).toContain("上次購物車變更尚待確認");expect(io.read).not.toHaveBeenCalled();expect(io.checkout).not.toHaveBeenCalled();
 });
 it("exact trusted rejection clears only original lookup and requires human confirmation, no retry",async()=>{
  io.remove.mockImplementation(async p=>{throw {data:{operationRejection:{actorId:10,kind:"mall_cart_remove",subjectId:1,key:p.operationKey,state:"rejected_before_write",sideEffects:"none",code:"CART_CHANGED"}}};});await mount();await click("移除勾選商品");expect(readPendingCartOperation(10)).toBeNull();expect(container.textContent).toContain("已確認未寫入");expect(io.remove).toHaveBeenCalledTimes(1);expect(nodes().some(e=>props(e).href==="/mall/checkout")).toBe(false);
 });
 it("same-tick double remove dispatches once",async()=>{let resolve!:(v:any)=>void;io.remove.mockImplementation(p=>new Promise(r=>{resolve=()=>r({...io.cart,operation:receipt(p,"mall_cart_remove")});}));await mount();const callback=props(button("移除勾選商品")).onClick;await act(async()=>{callback();callback();});expect(io.remove).toHaveBeenCalledTimes(1);await act(async()=>resolve(null));});
 it("late A receipt cannot clear B durable pointer or update B cache",async()=>{
  let finish!:(v:any)=>void;io.remove.mockImplementation(p=>new Promise(r=>{const result={...io.cart,operation:receipt(p,"mall_cart_remove")};finish=()=>r(result);}));await mount();await click("移除勾選商品");const b=cartOperationIdentity(20,"mall_cart_update",1,"v414_update_1_actor_b");store.setItem("runpiggy_v414_cart_pending:20",JSON.stringify(b));await act(async()=>{io.actor=20;io.user={...io.user,id:20};await resetWebSession(20);});await act(async()=>finish(null));expect(store.getItem("runpiggy_v414_cart_pending:20")).toBe(JSON.stringify(b));expect(store.getItem("runpiggy_v414_cart_pending:10")).not.toBeNull();expect(io.setData).not.toHaveBeenCalled();
 });
 it("unavailable correction component is read-only on both pages; ordinary CartLine retains keyed quantity correction",async()=>{
  io.cart.items[0].available=false;io.cart.items[0].unavailableCodes=["INSUFFICIENT_QUANTITY"];await mount();expect(props(button("確認調整數量")).disabled).toBe(true);expect(props(button("移除此品項")).disabled).toBe(true);await change("qty-1","1");await click("更新");expect(io.update.mock.calls[0][0]).toMatchObject({id:1,quantity:1,operationKey:expect.stringMatching(/^v414_update_1_/)});
 });
 it("new invoice draft uses independent fresh profile email, not login email, and preserves dirty value",async()=>{await mount("checkout");expect(props(input("invoice-email")).value).toBe("invoice@example.test");await change("invoice-email","manual@example.test");io.profile={...io.profile,invoiceEmail:"changed@example.test"};await mount("checkout");expect(props(input("invoice-email")).value).toBe("manual@example.test");});
 it("late profile cannot overwrite dirty empty draft and missing projection never implies identity verification",async()=>{io.profile=undefined;await mount("checkout");await change("invoice-email","");io.profile={id:10,effectiveInvoiceEmail:"login@example.test"};await mount("checkout");expect(props(input("invoice-email")).value).toBe("");expect(container.textContent).toContain("不代表登入 Email 已驗證");});
 it("explicit nullable projection permits server effective compatibility email; foreign profile never prefills",async()=>{io.profile={id:10,invoiceEmail:null,effectiveInvoiceEmail:"legacy@example.test"};await mount("checkout");expect(props(input("invoice-email")).value).toBe("legacy@example.test");await remount("checkout");io.profile={id:20,invoiceEmail:"foreign@example.test",effectiveInvoiceEmail:"foreign@example.test"};await remount("checkout");expect(props(input("invoice-email")).value).toBe("");});
 it("unknown checkout freezes submitted invoice and never re-sends on profile changes",async()=>{await mount("checkout");await review();await submit();expect(io.checkout).toHaveBeenCalledTimes(1);expect(io.checkout.mock.calls[0][0].invoice.email).toBe("invoice@example.test");io.profile={...io.profile,invoiceEmail:"new@example.test"};await mount("checkout");expect(props(input("invoice-email")).value).toBe("invoice@example.test");expect(props(nodes().find(e=>e.tagName==="FIELDSET"&&e.textContent.includes("發票資料"))!).disabled).toBe(true);await submit();expect(io.checkout).toHaveBeenCalledTimes(1);});
 it("epoch/account change resets invoice draft and ignores foreign late projection",async()=>{await mount("checkout");await change("invoice-email","actor-a@example.test");await act(async()=>{io.actor=20;io.user={...io.user,id:20};await resetWebSession(20);});expect(props(input("invoice-email")).value).toBe("");io.profile={id:20,invoiceEmail:"actor-b@example.test",effectiveInvoiceEmail:"actor-b@example.test"};await mount("checkout");expect(props(input("invoice-email")).value).toBe("actor-b@example.test");});
 it("actual useCartChanges resets comparisons across epoch and preserves price/stock change notices",async()=>{
  let changes:any;function Probe({scope,cart}:any){changes=useCartChanges(scope,cart);return <div>{changes.changes.map((c:any)=>c.label).join("|")}</div>;}
  const a=fixture();await act(async()=>root.render(<Probe scope="10:1" cart={a}/>));const b=fixture();b.items[0].currentPrice="110.00";b.items[0].sku={...b.items[0].sku,availableQuantity:1};await act(async()=>root.render(<Probe scope="10:1" cart={b}/>));expect(container.textContent).toContain("採用單價");expect(container.textContent).toContain("可售數量");await act(async()=>root.render(<Probe scope="20:2" cart={b}/>));expect(changes.changes).toEqual([]);
 });
});
