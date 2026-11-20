import React from 'react';
import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest';
import {createWMFixture} from '/home/ubuntu/reports/v402/tests/WM/source-fixture';
const h=vi.hoisted(()=>({fixture:null as any,queries:{} as any,mutation:null as any,utils:null as any,read:vi.fn(),navigate:vi.fn(),rows:new Map<string,string>(),failSave:false}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useId:()=>h.fixture.useMemo(()=>`rop-local-${Math.random()}`,[]),useState:(v:unknown)=>h.fixture.useState(v),useRef:(v:unknown)=>h.fixture.useRef(v),useEffect:(fn:any,deps:any)=>h.fixture.useEffect(fn,deps),useMemo:(fn:any,deps:any)=>h.fixture.useMemo(fn,deps),useSyncExternalStore:(_s:any,get:any)=>get()}));
vi.mock('../client/src/lib/trpc',()=>({trpc:{useUtils:()=>h.utils,mall:{config:{useQuery:()=>h.queries.config},cart:{useQuery:()=>h.queries.cart},checkout:{useMutation:()=>h.mutation}}}}));
vi.mock('../client/src/_core/hooks/useAuth',()=>({useAuth:()=>({user:{id:11,name:'本機會員'},loading:false})}));
vi.mock('wouter',()=>({Link:(p:any)=><a {...p}/>,useLocation:()=>['/mall',h.navigate],useSearch:()=>''}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn()}}));
vi.mock('../client/src/components/ui/button',()=>({Button:(p:any)=><button {...p}/>}));
vi.mock('../client/src/components/ui/input',()=>({Input:'input'}));
vi.mock('../client/src/components/ui/label',()=>({Label:'label'}));
vi.mock('../client/src/components/ui/textarea',()=>({Textarea:'textarea'}));
vi.mock('../client/src/components/ui/badge',()=>({Badge:'span'}));
vi.mock('../client/src/components/ui/card',()=>({Card:'div',CardContent:'div',CardHeader:'div',CardTitle:'h3'}));
import {resetWebSession} from '../client/src/lib/v402W0/session';
import {saveOperationIndex,loadOperationIndex,loadDirectReceiptIndex,OPERATION_INDEX_KEY} from '../client/src/lib/operationFeedback';
import {CheckoutContent} from '../client/src/pages/mall/Checkout';
const proof={kind:'mall_proof',key:'unknown_proof_original',paymentId:81,action:'SUBMITTED'} as const;
const review={kind:'mall_review',key:'unknown_review_original',paymentId:82,action:'REJECTED'} as const;
const original={kind:'mall_checkout',key:'checkout_original'} as const;
const render=():any[]=>h.fixture.render(<CheckoutContent/>);
const content=(v:any):string=>Array.isArray(v)?v.map(content).join(''):typeof v==='string'||typeof v==='number'?String(v):v?.props?content(v.props.children):'';
const text=(nodes:any[])=>nodes.map(n=>content(n.props.children)).join('\n');
const button=(nodes:any[],label:string)=>nodes.find(n=>n.type==='button'&&content(n.props.children)===label);
const tick=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
function retained(){expect(loadDirectReceiptIndex(11,'mall_proof',81)).toEqual(proof);expect(loadDirectReceiptIndex(11,'mall_review',82)).toEqual(review);}
function query(data:any){return{data,error:null,isLoading:false,isFetching:false,refetch:vi.fn().mockResolvedValue({data,error:null})};}
async function submit(){let t=render();t.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});t=render();t.find(n=>n.type==='form').props.onSubmit({preventDefault:vi.fn()});await vi.waitFor(()=>expect(text(render())).not.toContain('確認訂單中…'));await tick();render();await tick();}
beforeEach(async()=>{
 h.fixture=createWMFixture();h.rows=new Map();h.failSave=false;h.navigate.mockClear();h.read.mockReset().mockResolvedValue({state:'confirmed',resourceType:'mall_order',resourceIds:[9]});
 const storage={getItem:(k:string)=>h.rows.get(k)??null,setItem:(k:string,v:string)=>{if(h.failSave&&k===OPERATION_INDEX_KEY)throw Error('LOCAL_STORAGE_FAILURE');h.rows.set(k,v);},removeItem:(k:string)=>h.rows.delete(k)};
 vi.stubGlobal('sessionStorage',storage);vi.stubGlobal('window',{sessionStorage:storage,crypto:globalThis.crypto,setTimeout,clearTimeout});await resetWebSession(11);
 const price={originalPrice:'100.01',effectivePrice:'100.01',salePrice:null,promotion:null};
 const cart={items:[{id:1,productId:2,skuId:3,quantity:2,deliveryMode:'WAREHOUSE',selected:true,updatedAt:'2026-11-17T00:00:00Z',currentPrice:'100.01',lineTotal:'200.02',available:true,unavailableCodes:[],product:{id:2,name:'本機商品'},sku:{id:3,skuCode:'LOCAL3',saleMode:'IN_STOCK',warehousePrice:'100.01',directPrice:'100.01',warehousePricing:price,directPricing:price,availableQuantity:8},warehouse:{id:4,name:'指定倉'}}],subtotal:'200.02'};
 h.queries={cart:query(cart),config:query({enabled:true})};h.mutation={mutateAsync:vi.fn().mockResolvedValue({orderId:9,orderNo:'LOCAL9',amount:'200.02'})};h.utils={client:{operationResults:{get:{query:h.read}}},mall:{cart:{invalidate:vi.fn()},orders:{invalidate:vi.fn()}}};
 expect(saveOperationIndex(11,proof)).toBe(true);expect(saveOperationIndex(11,review)).toBe(true);
});
afterEach(()=>h.fixture.unmount());
describe('ROP exact Checkout cleanup with real original store',()=>{
 it('cold original GET success removes only checkout and retains both unknown payments',async()=>{saveOperationIndex(11,original);const t=render();expect(h.read).not.toHaveBeenCalled();expect(button(t,'確認送出結果')).toBeUndefined();await tick();expect(h.read).toHaveBeenCalledOnce();expect(h.read).toHaveBeenCalledWith(original);expect(h.mutation.mutateAsync).not.toHaveBeenCalled();expect(h.navigate).toHaveBeenCalledWith('/mall/orders/9');expect(loadOperationIndex(11)).toBeNull();retained();});
 it('fresh checkout success removes only its exact key',async()=>{await submit();expect(h.mutation.mutateAsync).toHaveBeenCalledOnce();expect(h.navigate).toHaveBeenCalledWith('/mall/orders/9');expect(loadOperationIndex(11)).toBeNull();retained();});
 it('lost checkout response followed by explicit original GET removes only its exact key',async()=>{let saved:any;h.mutation.mutateAsync.mockImplementation(async()=>{saved=loadOperationIndex(11);throw Error('LOST');});await submit();expect(saved?.kind).toBe('mall_checkout');retained();expect(button(render(),'確認送出結果')).toBeUndefined();await tick();await tick();expect(h.read).toHaveBeenCalledOnce();expect(h.read).toHaveBeenCalledWith(saved);expect(h.mutation.mutateAsync).toHaveBeenCalledOnce();expect(h.navigate).toHaveBeenCalledWith('/mall/orders/9');expect(loadOperationIndex(11)).toBeNull();retained();});
 it('cold exact removal failure retains original readable lock and every other receipt',async()=>{saveOperationIndex(11,original);h.failSave=true;expect(button(render(),'確認送出結果')).toBeUndefined();await tick();expect(h.read).toHaveBeenCalledOnce();expect(h.read).toHaveBeenCalledWith(original);expect(h.mutation.mutateAsync).not.toHaveBeenCalled();expect(h.navigate).not.toHaveBeenCalled();expect(loadOperationIndex(11)).toEqual(original);expect(text(render())).toContain('訂單已確認');retained();});
 it('fresh confirmed result with removal failure is not called a failed checkout or dispatched twice',async()=>{h.mutation.mutateAsync.mockImplementation(async()=>{h.failSave=true;return{orderId:9,orderNo:'LOCAL9',amount:'200.02'};});await submit();expect(h.navigate).not.toHaveBeenCalled();expect(text(render())).toContain('訂單已確認');expect(h.mutation.mutateAsync).toHaveBeenCalledOnce();expect(loadOperationIndex(11)?.kind).toBe('mall_checkout');retained();});
 it('failed initial save sends no mutation; one automatic original-key GET is allowed',async()=>{h.failSave=true;let resolve!:(value:unknown)=>void;h.read.mockReturnValue(new Promise(r=>resolve=r));await submit();expect(h.mutation.mutateAsync).not.toHaveBeenCalled();expect(text(render())).toContain("本次尚未送出，請保留本頁並查看訂單紀錄，勿另開頁面重複下單。");expect(button(render(),'確認送出結果')).toBeUndefined();await tick();expect(h.read).toHaveBeenCalledOnce();expect(h.read.mock.calls[0][0].kind).toBe('mall_checkout');resolve({state:'unconfirmed',status:'APPROVED'});await tick();expect(h.mutation.mutateAsync).not.toHaveBeenCalled();retained();});
 it('late account-A cold receipt cannot remove account-B unknown indexes or navigate',async()=>{saveOperationIndex(11,original);let resolve!:(value:unknown)=>void;h.read.mockReturnValue(new Promise(r=>resolve=r));render();await tick();expect(h.read).toHaveBeenCalledOnce();expect(h.read).toHaveBeenCalledWith(original);await resetWebSession(22);saveOperationIndex(22,proof);saveOperationIndex(22,review);resolve({state:'confirmed',resourceType:'mall_order',resourceIds:[9]});await tick();expect(h.navigate).not.toHaveBeenCalled();expect(loadDirectReceiptIndex(22,'mall_proof',81)).toEqual(proof);expect(loadDirectReceiptIndex(22,'mall_review',82)).toEqual(review);});
});
