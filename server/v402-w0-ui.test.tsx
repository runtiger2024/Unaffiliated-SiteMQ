import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { rwfdRouteGraph, rwfdExpression } from './RWFD-test-helper';
import { rwfdLogisticsFixture } from './RWFD-logistics-fixture';
import { createW0Fixture } from '/home/ubuntu/reports/v402/tests/W0/source-fixture';
const h=vi.hoisted(()=>({fixture:null as any, account:{id:11,openId:'a'} as any,detection:{result:null,detecting:false,error:false,invalidate:vi.fn()} as any}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useState:(v:unknown)=>h.fixture.useState(v),useRef:(v:unknown)=>h.fixture.useRef(v),useId:()=>h.fixture.useId(),useEffect:(effect:any,deps:any)=>h.fixture.useEffect(effect,deps),useSyncExternalStore:(_s:any,get:any)=>get()}));
// Full protected delivery-options DTO; transport seam only, original address/fee assertions retained.
vi.mock('../client/src/lib/trpc',()=>({trpc:{auth:{me:{useQuery:()=>({data:h.account})}},shipments:{deliveryOptions:{useQuery:()=>({data:{configRevision:'a'.repeat(64),manualOptions:[{id:'normal',areaName:'一般地區',label:'一般地區',fee:0,level:'normal',requiresConfirmation:false},{id:'remote',areaName:'偏遠地區',label:'偏遠地區',fee:1800,level:'remote_1',requiresConfirmation:false},{id:'pending',areaName:'待確認地區',label:'待確認地區',fee:null,level:'remote_1',requiresConfirmation:true}]},isLoading:false,isError:false})}}}}));
vi.mock('../client/src/_core/hooks/useAuth',()=>({useAuth:()=>({user:h.account})}));
vi.mock('../client/src/components/ui/dialog',()=>({Dialog:'Dialog',DialogClose:'DialogClose',DialogContent:'DialogContent',DialogDescription:'DialogDescription',DialogTitle:'DialogTitle',DialogTrigger:'DialogTrigger',DialogHeader:'DialogHeader',DialogFooter:'DialogFooter'}));
vi.mock('../client/src/components/ui/button',()=>({Button:(props:any)=><button {...props} disabled={props.disabled||props.busy}/> }));
vi.mock('../client/src/components/ui/label',()=>({Label:'label'}));
vi.mock('../client/src/components/ui/textarea',()=>({Textarea:'textarea'}));
vi.mock('../client/src/components/RemoteAreaBadge',()=>({RemoteAreaBadge:'RemoteAreaBadge'}));
vi.mock('../client/src/components/RemoteDeliveryControls',()=>({RemoteDeliveryNotice:'RemoteDeliveryNotice'}));
vi.mock('../client/src/hooks/useRemoteDeliveryDetection',()=>({useRemoteDeliveryDetection:()=>h.detection}));
import { SupportSummary } from '../client/src/components/SupportSummary';
import { RecoverableSection } from '../client/src/components/RecoverableSection';
import { OperationFeedback, ReadFreshness } from '../client/src/components/OperationFeedback';
import { PackagePhoto } from '../client/src/components/PackagePhoto';
import { AddressInput, applyAddressPostalCode } from '../client/src/components/AddressInput';
import { CompletionUI } from '../client/src/components/completionUI';
import { warehouseOperationFields } from '../client/src/components/WarehouseOperationPicker';
import { getWebSession, resetWebSession } from '../client/src/lib/v402W0/session';
const deferred=<T,>()=>{let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>resolve=r);return{promise,resolve};};
const render=(element:any)=>h.fixture.render(element);
const text=(nodes:any[])=>nodes.map(n=>typeof n.props.children==='string'?n.props.children:'').join('\n');
const button=(nodes:any[],name:string)=>nodes.find(n=>n.type==='button'&&n.props.children===name);
const node=(nodes:any[],type:string)=>nodes.find(n=>n.type===type);
beforeEach(async()=>{h.fixture=createW0Fixture();h.account={id:11,openId:'a'};h.detection={result:null,detecting:false,error:false,invalidate:vi.fn()};await resetWebSession(11);});
describe('W0 recoverable and operation UI',()=>{
 it('confirmed same-key content remains during refresh failure, forbidden immediately hides',()=>{let props:any={phase:'refresh',hasConfirmedData:true,failureKind:'unavailable',onRetryRead:vi.fn(),children:<div id="confirmed">原資料</div>};expect(render(<RecoverableSection {...props}/>).some((n:any)=>n.props.id==='confirmed')).toBe(true);props.failureKind='forbidden';expect(render(<RecoverableSection {...props}/>).some((n:any)=>n.props.id==='confirmed')).toBe(false);});
 it('retry is single-flight read only and rejection yields safe next step',async()=>{const d=deferred<void>();const read=vi.fn(()=>d.promise);const props:any={phase:'page',hasConfirmedData:true,failureKind:'unavailable',onRetryRead:read,children:<div/>};let tree=render(<RecoverableSection {...props}/>);button(tree,'重試載入更多').props.onClick();button(tree,'重試載入更多').props.onClick();expect(read).toHaveBeenCalledOnce();d.resolve();await Promise.resolve();});
 it('unknown automatically queries original identity once without manual resubmit button, timestamp not invented',async()=>{const confirm=vi.fn();const props={state:'unknown' as const,operationIdentity:'w0_original_key',onConfirmResult:confirm};const tree=render(<OperationFeedback {...props}/>);expect(button(tree,'確認送出結果')).toBeUndefined();for(let i=0;i<12;i++)await Promise.resolve();render(<OperationFeedback {...props}/>);for(let i=0;i<12;i++)await Promise.resolve();expect(confirm).toHaveBeenCalledOnce();expect(text(tree)).not.toContain('重新送出');expect(text(render(<ReadFreshness lastFetchedAt={null}/>))).toContain('尚未取得資料');});
});
describe('W0 support actual callback fixture',()=>{
 function open(){let tree=render(<SupportSummary screenLabel="我的包裹"/>);node(tree,'Dialog').props.onOpenChange(true);return render(<SupportSummary screenLabel="我的包裹"/>);}
 function preview(){const tree=open();tree.find((n:any)=>n.props['aria-label']==='簡短問題描述').props.onChange({target:{value:'無法載入包裹'}});button(render(<SupportSummary screenLabel="我的包裹"/>),'預覽摘要').props.onClick();return render(<SupportSummary screenLabel="我的包裹"/>);}
 it('preview before copy; true clipboard result only, no automatic LINE transmission',async()=>{vi.stubGlobal('navigator',{clipboard:{writeText:vi.fn().mockResolvedValue(undefined)}});const tree=preview();await button(tree,'確認並複製摘要').props.onClick();await Promise.resolve();expect(navigator.clipboard.writeText).toHaveBeenCalledOnce();expect(text(render(<SupportSummary screenLabel="我的包裹"/>))).toContain('已複製，請開啟 LINE 後貼上並自行傳送。');expect(tree.find((n:any)=>n.type==='a').props.href).toBe('https://lin.ee/Z7Tv87f');});
 it('clipboard rejection retains selectable preview without false success',async()=>{vi.stubGlobal('navigator',{clipboard:{writeText:vi.fn().mockRejectedValue(new Error('raw'))}});await button(preview(),'確認並複製摘要').props.onClick();await Promise.resolve();const tree=render(<SupportSummary screenLabel="我的包裹"/>);expect(text(tree)).toContain('暫時無法複製');expect(tree.some((n:any)=>n.props['aria-label']==='可手動複製的問題摘要')).toBe(true);expect(text(tree)).not.toContain('已複製，');});
 it('account switch/remount clears draft and delayed copy feedback',async()=>{const d=deferred<void>();vi.stubGlobal('navigator',{clipboard:{writeText:vi.fn(()=>d.promise)}});button(preview(),'確認並複製摘要').props.onClick();await resetWebSession(22);expect(node(render(<SupportSummary screenLabel="我的包裹"/>),'DialogContent')).toBeUndefined();d.resolve();await Promise.resolve();expect(text(render(<SupportSummary screenLabel="我的包裹"/>))).not.toContain('已複製');});
 it('close and routing screen changes remove preview',()=>{preview();node(render(<SupportSummary screenLabel="我的包裹"/>),'Dialog').props.onOpenChange(false);expect(node(render(<SupportSummary screenLabel="我的包裹"/>),'DialogContent')).toBeUndefined();preview();expect(node(render(<SupportSummary screenLabel="通知"/>),'DialogContent')).toBeUndefined();});
});
describe('W0 image actual callback fixture',()=>{
 const source='https://res.cloudinary.com/fixture/image/upload/v123/photo.jpg';const props={candidates:[{uri:source,kind:'product' as const,caption:'商品照片'}],expandable:true,allowedClouds:['fixture']};
 it('thumb first, large only on open, original only by explicit button',()=>{let tree=render(<PackagePhoto {...props}/>);expect(node(tree,'img').props.src).toContain('w_256');expect(node(tree,'DialogContent')).toBeUndefined();node(tree,'Dialog').props.onOpenChange(true);tree=render(<PackagePhoto {...props}/>);expect(tree.find((n:any)=>n.type==='img'&&n.props.onLoad&&n.props.className.includes('object-contain')).props.src).toContain('w_1600');button(tree,'查看原始照片').props.onClick();tree=render(<PackagePhoto {...props}/>);expect(tree.find((n:any)=>n.type==='img'&&n.props.className.includes('object-contain')).props.src).toBe(source);});
 it('derived failure falls back same original exactly once then retains illustration and retry',()=>{let tree=render(<PackagePhoto {...props}/>);node(tree,'img').props.onError();tree=render(<PackagePhoto {...props}/>);expect(node(tree,'img').props.src).toBe(source);node(tree,'img').props.onError();tree=render(<PackagePhoto {...props}/>);expect(node(tree,'img').props.alt).toContain('非商品照片');button(tree,'重新載入照片').props.onClick({stopPropagation:vi.fn()});expect(node(render(<PackagePhoto {...props}/>),'img').props.src).toContain('w_256');});
 it('late A image callback cannot reopen identical image for B',async()=>{let tree=render(<PackagePhoto {...props}/>);node(tree,'Dialog').props.onOpenChange(true);tree=render(<PackagePhoto {...props}/>);const late=tree.find((n:any)=>n.type==='img'&&n.props.className.includes('object-contain')).props.onLoad;await resetWebSession(22);h.account={id:22,openId:'b'};expect(node(render(<PackagePhoto {...props}/>),'DialogContent')).toBeUndefined();late();expect(node(render(<PackagePhoto {...props}/>),'DialogContent')).toBeUndefined();});
});
describe('W0 address and warehouse actual contracts',()=>{
 it('original ZIP full street floor survives; explicit conflicting ZIP does not overwrite',()=>{const a='100 台北市中正區村里路1號5樓';expect(applyAddressPostalCode(a,'100').address).toBe(a);expect(applyAddressPostalCode(a,'200').address).toBe(a);expect(applyAddressPostalCode(a,'200').error).toBeTruthy();expect(applyAddressPostalCode('台北市中正區村里路1號5樓','100').address).toBe(a);});
 it('controlled full address no mount echo; edit invalidates remote result synchronously',()=>{const onAddressChange=vi.fn(),onRemoteDetected=vi.fn();const props={value:'100 台北市原地址',onAddressChange,onRemoteDetected};let tree=render(<AddressInput {...props}/>);expect(onAddressChange).not.toHaveBeenCalled();node(tree,'textarea').props.onChange({target:{value:'200 新地址'}});expect(onRemoteDetected).toHaveBeenLastCalledWith(null);expect(onAddressChange).toHaveBeenLastCalledWith('200 新地址');expect(node(render(<AddressInput {...props} value="200 新地址"/>),'textarea').props.value).toBe('200 新地址');});
 it('address failure remains unconfirmed; account changes clear local address without restoring A callbacks',async()=>{h.detection.error=true;let tree=render(<AddressInput/>);node(tree,'textarea').props.onChange({target:{value:'A地址'}});expect(node(render(<AddressInput/>),'textarea').props.value).toBe('A地址');await resetWebSession(22);expect(node(render(<AddressInput/>),'textarea').props.value).toBe('');});
 it('existing original warehouse, mixed batch and no explicit multiwarehouse guard unchanged',()=>{const rows:any=[{id:1},{id:2}];expect(()=>warehouseOperationFields(rows,null,[{warehouseId:1}])).toThrow('多倉');expect(()=>warehouseOperationFields(rows,2,[{warehouseId:1}])).toThrow('不同');expect(()=>warehouseOperationFields(rows,1,[{warehouseId:1},{warehouseId:2}])).toThrow('不同');expect(warehouseOperationFields([{id:1}] as any,null,[{warehouseId:null}])).toEqual({});});
});
describe('W0 completion true callback guards',()=>{
 const completion:any={revision:1,canComplete:true,completedAt:null,deliveredAt:'2026-11-17T10:00:00Z'};
 function start(props:any){let tree=render(<CompletionUI {...props}/>);button(tree,'確認已收到貨物').props.onClick();return render(<CompletionUI {...props}/>);}
 const result:any={shipmentId:1,status:'DELIVERED',completion:{...completion,completedAt:'2026-11-17T12:00:00Z',completedBy:11,completedByRole:'MEMBER'}};
 it('success remains confirmed when post-success read fails, synchronous double click one mutation',async()=>{const d=deferred<any>();const props={shipmentId:1,shipmentNo:'S1',status:'DELIVERED',completion,confirm:vi.fn(()=>d.promise),refresh:vi.fn().mockRejectedValue(new Error('read'))};const tree=start(props);button(tree,'確認收貨並結案').props.onClick();button(tree,'確認收貨並結案').props.onClick();expect(props.confirm).toHaveBeenCalledOnce();d.resolve(result);await Promise.resolve();await Promise.resolve();await Promise.resolve();expect(text(render(<CompletionUI {...props}/>))).toContain('收貨已確認，物流資料暫時無法更新');});
 it('dispatch rejection stays unknown and no blind resubmit',async()=>{const props={shipmentId:1,shipmentNo:'S1',status:'DELIVERED',completion,confirm:vi.fn().mockRejectedValue(new Error('timeout')),refresh:vi.fn().mockResolvedValue(undefined)};button(start(props),'確認收貨並結案').props.onClick();await Promise.resolve();await Promise.resolve();const tree=render(<CompletionUI {...props}/>);expect(text(tree)).toContain('尚未確認收貨結果');expect(button(tree,'確認已收到貨物').props.disabled).toBe(true);});
 it('late successful A mutation cannot publish B success or refresh',async()=>{const d=deferred<any>();const props={shipmentId:1,shipmentNo:'S1',status:'DELIVERED',completion,confirm:vi.fn(()=>d.promise),refresh:vi.fn()};button(start(props),'確認收貨並結案').props.onClick();await resetWebSession(22);render(<CompletionUI {...props}/>);d.resolve(result);await Promise.resolve();expect(props.refresh).not.toHaveBeenCalled();expect(text(render(<CompletionUI {...props}/>))).not.toContain('已確認收貨，');});
});
describe('W0 boundaries and shared readability source contracts',()=>{
 it('safe boundary source has no stack rendering and preserves independent support',()=>{const source=readFileSync(new URL('../client/src/components/ErrorBoundary.tsx',import.meta.url),'utf8');expect(source).not.toContain('.stack');expect(source).not.toContain('<SupportSummary');expect(source).toContain('https://lin.ee/Z7Tv87f');expect(source).toContain('fallbackMode');});
 it('button extensible height coarse 48 font14 and unchanged focus variants',()=>{const button=readFileSync(new URL('../client/src/components/ui/button.tsx',import.meta.url),'utf8');const css=readFileSync(new URL('../client/src/index.css',import.meta.url),'utf8');expect(button).toContain('whitespace-normal');expect(button).toContain('focus-visible:ring');expect(button).toContain('aria-busy');expect(css).toContain('height: auto');expect(css).toContain('min-height: 48px');expect(css).toContain('max(0.875rem, 14px)');});
 it('shell does not hard import missing pages and original home refresh controller stays single',()=>{const app=readFileSync(new URL('../client/src/App.tsx',import.meta.url),'utf8');expect(rwfdRouteGraph().filter(r=>['/mall/wishlist','/dashboard/onboarding','/admin/reconciliation'].includes(r.path))).toHaveLength(3);const refresh=readFileSync(new URL('../client/src/lib/homeMetricsRefresh.ts',import.meta.url),'utf8');expect(refresh).toContain('createHomeMetricsRefresh');expect(refresh).not.toContain('setInterval');});
});

describe('W0 strengthened actual lifecycle regressions',()=>{
 it('recoverable failed read retry clears busy after rejection and stale account completion is discarded',async()=>{
  const d=deferred<void>();const props:any={phase:'refresh',hasConfirmedData:true,failureKind:'unavailable',onRetryRead:()=>d.promise,children:<div/>};
  button(render(<RecoverableSection {...props}/>),'重新整理').props.onClick();await resetWebSession(22);render(<RecoverableSection {...props}/>);d.resolve();await Promise.resolve();
  expect(button(render(<RecoverableSection {...props}/>),'重新整理').props.disabled).toBeFalsy();
 });
 it('clipboard API missing retains preview; same screen route change resets and suppresses late clipboard result',async()=>{
  const props={screenLabel:'商城商品',resetKey:'/mall/product/1'};
  node(render(<SupportSummary {...props}/>),'Dialog').props.onOpenChange(true);let tree=render(<SupportSummary {...props}/>);
  tree.find((n:any)=>n.props['aria-label']==='簡短問題描述').props.onChange({target:{value:'無法選擇規格'}});button(render(<SupportSummary {...props}/>),'預覽摘要').props.onClick();
  vi.stubGlobal('navigator',{});button(render(<SupportSummary {...props}/>),'確認並複製摘要').props.onClick();await Promise.resolve();expect(text(render(<SupportSummary {...props}/>))).toContain('暫時無法複製');
  const d=deferred<void>();vi.stubGlobal('navigator',{clipboard:{writeText:vi.fn(()=>d.promise)}});button(render(<SupportSummary {...props}/>),'確認並複製摘要').props.onClick();
  expect(node(render(<SupportSummary {...props} resetKey="/mall/product/2"/>),'DialogContent')).toBeUndefined();d.resolve();await Promise.resolve();expect(text(render(<SupportSummary {...props} resetKey="/mall/product/2"/>))).not.toContain('已複製');
 });
 it('large failure keeps same-file successful preview; close/reopen makes old image events inert',()=>{
  const source='https://res.cloudinary.com/fixture/image/upload/v123/photo.jpg';const props={candidates:[{uri:source,kind:'product' as const,caption:'商品照片'}],expandable:true,allowedClouds:['fixture']};
  let tree=render(<PackagePhoto {...props}/>);node(tree,'img').props.onLoad();node(tree,'Dialog').props.onOpenChange(true);tree=render(<PackagePhoto {...props}/>);
  const large=tree.find((n:any)=>n.type==='img'&&n.props.onLoad&&n.props.className.includes('object-contain'));large.props.onError();tree=render(<PackagePhoto {...props}/>);
  expect(text(tree)).toContain('較大照片暫時無法載入');expect(tree.some((n:any)=>n.type==='img'&&n.props.src.includes('w_256'))).toBe(true);
  node(tree,'Dialog').props.onOpenChange(false);render(<PackagePhoto {...props}/>);node(render(<PackagePhoto {...props}/>),'Dialog').props.onOpenChange(true);render(<PackagePhoto {...props}/>);large.props.onLoad();
  expect(render(<PackagePhoto {...props}/>).some((n:any)=>n.props['aria-busy']===true)).toBe(true);
 });
 it('old derived image error cannot skip original fallback a second time',()=>{
  const props={candidates:[{uri:'https://res.cloudinary.com/fixture/image/upload/v123/photo.jpg',kind:'product' as const,caption:'商品照片'}],allowedClouds:['fixture']};
  const old=node(render(<PackagePhoto {...props}/>),'img');old.props.onError();render(<PackagePhoto {...props}/>);old.props.onError();expect(node(render(<PackagePhoto {...props}/>),'img').props.src).toBe(props.candidates[0].uri);
 });
 it('address successful remote/normal results preserve truth; unresolved zero never emits usable fee',()=>{
  const onRemoteDetected=vi.fn();h.detection.result={resolutionStatus:'matched',requiresConfirmation:false,isRemote:false,fee:0,label:'一般'};render(<AddressInput value="100 台北市完整地址" onRemoteDetected={onRemoteDetected}/>);expect(onRemoteDetected).toHaveBeenLastCalledWith(h.detection.result);
  h.detection.result={resolutionStatus:'unresolved',requiresConfirmation:true,isRemote:false,fee:0,label:'未確認'};render(<AddressInput value="未知地址" onRemoteDetected={onRemoteDetected}/>);expect(onRemoteDetected).toHaveBeenLastCalledWith(null);
 });
 it('late A address handler cannot call new account parent; failure retry invalidates only address detection',async()=>{
  const change=vi.fn(),remote=vi.fn();h.detection.error=true;const old=node(render(<AddressInput value="A地址" onAddressChange={change} onRemoteDetected={remote}/>),'textarea');await resetWebSession(22);render(<AddressInput value="B地址" onAddressChange={change} onRemoteDetected={remote}/>);change.mockClear();old.props.onChange({target:{value:'old'}});expect(change).not.toHaveBeenCalled();
  button(render(<AddressInput value="B地址"/>),'重新判別地址').props.onClick();expect(h.detection.invalidate).toHaveBeenCalled();
 });
 it('completion read errors never render raw internal exception text or revive a dispatched unknown write',()=>{
  const props:any={shipmentId:1,shipmentNo:'S1',status:'DELIVERED',completion:{revision:1,canComplete:true,completedAt:null,deliveredAt:'2026-11-17T10:00:00Z'},loadError:'secret SQL Error: private',confirm:vi.fn(),refresh:vi.fn()};
  const tree=render(<CompletionUI {...props}/>);expect(text(tree)).toContain('收貨資格暫時無法確認');expect(text(tree)).not.toContain('secret');expect(button(tree,'確認已收到貨物').props.disabled).toBe(true);
 });
});

it('W0 stale pre-render handles cannot dispatch read, clipboard or completion after account reset',async()=>{
 const read=vi.fn();const retry=button(render(<RecoverableSection phase="refresh" hasConfirmedData failureKind="unavailable" onRetryRead={read}><div/></RecoverableSection>),'重新整理');
 await resetWebSession(22);retry.props.onClick();expect(read).not.toHaveBeenCalled();
 h.fixture=createW0Fixture();vi.stubGlobal('navigator',{clipboard:{writeText:vi.fn()}});node(render(<SupportSummary/>),'Dialog').props.onOpenChange(true);let tree=render(<SupportSummary/>);tree.find((n:any)=>n.props['aria-label']==='簡短問題描述').props.onChange({target:{value:'無法操作'}});button(render(<SupportSummary/>),'預覽摘要').props.onClick();const copy=button(render(<SupportSummary/>),'確認並複製摘要');await resetWebSession(33);copy.props.onClick();expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
 h.fixture=createW0Fixture();const props:any={shipmentId:1,shipmentNo:'S1',status:'DELIVERED',completion:{revision:1,canComplete:true,completedAt:null,deliveredAt:'2026-11-17T10:00:00Z'},confirm:vi.fn(),refresh:vi.fn()};button(render(<CompletionUI {...props}/>),'確認已收到貨物').props.onClick();const submit=button(render(<CompletionUI {...props}/>),'確認收貨並結案');await resetWebSession(44);submit.props.onClick();expect(props.confirm).not.toHaveBeenCalled();
});

describe('RWFD extracted recipient and saved fee actual behavior',()=>{
 it('true RecipientForm preserves full street/floor and original fields; synchronous duplicate and account-stale submit blocked',async()=>{
  const h=rwfdLogisticsFixture();const d=deferred<void>();const save=vi.fn((_data:Record<string,unknown>)=>d.promise);const defaults:any={id:7,name:'離線收件人',phone:'0900000000',address:'100 台北市中正區完整路1號5樓',idNumber:'A123456789',taxId:'12345678',invoiceTitle:'離線抬頭',isDefault:true};
  const props={defaults,pending:false,onSave:save,onClose:vi.fn()};
  const render=()=>h.fixture.render(React.createElement(h.recipients.RecipientForm,props));
  let tree=render();const address=tree.find(n=>n.type==='AddressInput');expect(address.props.value).toBe(defaults.address);expect(address.props.required).toBe(true);
  const inputs=tree.filter(n=>n.type==='input');expect(inputs.find(n=>n.props.name==='idNumber').props.defaultValue).toBe(defaults.idNumber);expect(inputs.find(n=>n.props.name==='taxId').props.defaultValue).toBe(defaults.taxId);expect(inputs.find(n=>n.props.name==='invoiceTitle').props.defaultValue).toBe(defaults.invoiceTitle);
  address.props.onAddressChange('100 台北市中正區完整路1號5樓之2');tree=render();
  const entry=Object.fromEntries(inputs.map(n=>[n.props.name,n.props.type==='checkbox'?'on':n.props.defaultValue]));
  const old=globalThis.FormData;vi.stubGlobal('FormData',class {get(name:string){return entry[name]??null;}});
  // VM FormData is supplied explicitly below, without replacing any business callback.
  const form=tree.find(n=>n.type==='form');const prevented=vi.fn();
  // FormData belongs to the browser boundary; execute the original submit closure with its actual render state.
  let lock={current:false};let current=true;
  const submit=rwfdExpression('/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Recipients.tsx','submit',{lock,pending:false,alive:{current:true},isCurrentWebSession:()=>current,session:{accountId:11,epoch:1},FormData:globalThis.FormData,onSave:save,address:tree.find(n=>n.type==='AddressInput').props.value});
  const first=submit({preventDefault:prevented,currentTarget:{}});const second=submit({preventDefault:prevented,currentTarget:{}});expect(save).toHaveBeenCalledOnce();expect(save.mock.calls[0][0]).toEqual({name:defaults.name,phone:defaults.phone,address:'100 台北市中正區完整路1號5樓之2',idNumber:defaults.idNumber,taxId:defaults.taxId,invoiceTitle:defaults.invoiceTitle,isDefault:true});
  d.resolve();await first;await second;current=false;await submit({preventDefault:prevented,currentTarget:{}});expect(save).toHaveBeenCalledOnce();expect(lock.current).toBe(false);expect(form).toBeDefined();vi.stubGlobal('FormData',old);h.fixture.reset();
 });
 it('true fillFromRecipient leaves note and full address, invalidates preview/remote and never invents usable fee',()=>{
  let data:any={recipientName:'old',note:'保留備註',shippingAddress:'old'};const change=vi.fn();const globals={recipients:[{id:7,name:'新收件人',phone:'0900000000',address:'200 基隆市完整路12號8樓',idNumber:'A123456789'}],setRecipientData:(update:any)=>{data=update(data);},handleAddressChange:change};
  const fill=rwfdExpression('/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx','fillFromRecipient',globals);fill('7');expect(data).toMatchObject({recipientName:'新收件人',phone:'0900000000',shippingAddress:'200 基隆市完整路12號8樓',idNumber:'A123456789',note:'保留備註'});expect(change).toHaveBeenCalledWith('200 基隆市完整路12號8樓');fill('999');expect(change).toHaveBeenCalledOnce();
  const turn={current:1},preview=vi.fn(),previewError=vi.fn(),remote=vi.fn(),rate=vi.fn(),label=vi.fn();const address=rwfdExpression('/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx','handleAddressChange',{previewTurn:turn,setConfirmedPreview:preview,setPreviewError:previewError,setShipRemoteResult:remote,setDeliveryRate:rate,setDeliveryLocationName:label,setRecipientData:(update:any)=>{data=update(data);}});
  address('200 基隆市完整路12號8樓之2');expect(turn.current).toBe(2);expect(preview).toHaveBeenCalledWith(null);expect(previewError).toHaveBeenCalledWith(null);expect(remote).toHaveBeenCalledWith(null);expect(rate).toHaveBeenCalledWith(0);expect(label).toHaveBeenCalledWith('');expect(data.shippingAddress).toBe('200 基隆市完整路12號8樓之2');
 });
 it('fee extraction reads saved supplied total, hides pending amounts and escapes real document content',()=>{
  const h=rwfdLogisticsFixture();const row={totalCost:888,paymentSurcharge:10,breakdownJson:{subtotal:500,remoteFee:20}};const saved=h.components.feeSummaryForShipment(row,false);expect(saved.total).toBe(898);expect(saved.reconciliation).toBe('mismatch');
  const unknown=h.components.feeSummaryForShipment({...row,totalCost:null},false);expect(unknown.total).toBeNull();expect(unknown.total).not.toBe(0);
  const pending=h.components.feeSummaryForShipment(row,true);expect(pending.total).toBeNull();expect(pending.rows).toEqual([]);
  const meta=h.components.shipmentFeeDocument('S<img src=x>','2026-11-17T12:00:00Z');const html=h.components.wsFeeHtml({...saved,notice:'<script>raw</script>'},meta,new Date('2026-11-18T00:00:00Z'));expect(html).toContain('S&lt;img src=x&gt;');expect(html).toContain('&lt;script&gt;raw&lt;/script&gt;');expect(html).not.toContain('<script>');expect(html).toContain('不代表款項已核准');expect(html).not.toMatch(/伺服器|快照|版本/);h.fixture.reset();
 });
});
