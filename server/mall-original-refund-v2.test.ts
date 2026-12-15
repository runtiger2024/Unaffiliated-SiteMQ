import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as realMoney from '../shared/money';

function load(state='UNKNOWN', present=true) {
  let current=true, cursor=0; const slots:any[]=[];
  const full={orderId:77,paymentId:9,returnId:8,operationKey:'original_refund_77',originalOperationKey:'original_payment_77',gateway:'newebpay',amountCents:'18500',retryAllowed:false,success:true,completedAt:'2026-12-15T00:00:00.000Z',settledAt:'2026-12-15T00:00:00.000Z'};
  const mutate=vi.fn(async()=>({...full,state:'COMPLETED'})); const refetch=vi.fn(async()=>({}));
  const hooks={useRef:(v:any)=>{const i=cursor++;return slots[i]??(slots[i]={current:v});},useState:(v:any)=>{const i=cursor++;if(!(i in slots))slots[i]=v;return [slots[i],(x:any)=>{slots[i]=x}];},createElement:(type:any,props:any,...children:any[])=>({type,props:props??{},children})};
  const query={data:{...full,refund:present?{...full,state}:null},isLoading:false,error:null,refetch};
  const imports:any={react:hooks,'@/lib/money':realMoney,'@/lib/trpc':{trpc:{useUtils:()=>({client:{mallAdmin:{refundOriginalReceipt:{mutate}}}}),mallAdmin:{refundOriginalStatus:{useQuery:()=>query}}}},'@/components/ui/button':{Button:'button'},'@/components/ui/textarea':{Textarea:'textarea'},'@/lib/v402W0/session':{getWebSession:()=>({epoch:1}),isCurrentWebSession:()=>current}};
  const path=new URL('../client/src/pages/admin/v394/MallOriginalRefundStatus.tsx',import.meta.url).pathname;
  const code=ts.transpileModule(readFileSync(path,'utf8'),{fileName:path,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  const module={exports:{} as any};runInNewContext(code,{module,exports:module.exports,React:hooks,require:(id:string)=>{if(id in imports)return imports[id];throw Error('UNEXPECTED_IMPORT '+id)}});
  const render=()=>{cursor=0;return module.exports.MallOriginalRefundStatus({orderId:77,paymentId:9});};
  const nodes=(v:any):any[]=>!v||typeof v!=='object'?[]:[v,...(v.children??[]).flat(Infinity).flatMap(nodes)];
  return {render,nodes,mutate,refetch,query,expire:()=>{current=false}};
}
describe('商城原退款管理V2：真元件來源，React/DOM與tRPC傳輸邊界替身',()=>{
  it('只核對同一原退款；完成後清楚顯示185元，不提供新派送API',async()=>{const h=load();const tree=h.render();expect(h.nodes(tree).filter(n=>n.type==='p').map(n=>n.children.filter((x:any)=>typeof x==='string').join('')).join('')).toContain('NT$185');const b=h.nodes(tree).find(n=>n.type==='button');await b.props.onClick();await Promise.resolve();expect(h.mutate).toHaveBeenCalledWith({orderId:77,paymentId:9,returnId:8,operationKey:'original_refund_77'});await vi.waitFor(()=>expect(h.refetch).toHaveBeenCalledOnce());expect(JSON.stringify(h.render())).toContain('原含費實付已確認退款，付款／退單與原錢包小豬幣已同交易完成。');});
  it('尚未建立或已完成退款都無派送按鈕，只保留唯讀重新取得原狀態',()=>{for(const h of [load('UNKNOWN',false),load('COMPLETED')]){const buttons=h.nodes(h.render()).filter(n=>n.type==='button');expect(buttons.map(n=>n.children.join(''))).toEqual(['重新讀取原退款狀態']);expect(buttons.some(n=>n.children.join('').includes('派送')||n.children.join('').includes('查核原退款結果'))).toBe(false);expect(h.mutate).not.toHaveBeenCalled();}});
  it('切帳後舊元件不呈現金融資料，也不送出核對',async()=>{const h=load();const b=h.nodes(h.render()).find(n=>n.type==='button');h.expire();await b.props.onClick();expect(h.mutate).not.toHaveBeenCalled();expect(h.render()).toBeNull();});
});
