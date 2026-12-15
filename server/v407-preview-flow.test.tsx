vi.mock('../client/src/components/ui/alert-dialog',()=>({AlertDialog:({open,children}:any)=>open?<div role="alertdialog">{children}</div>:null,AlertDialogContent:'div',AlertDialogHeader:'header',AlertDialogTitle:'h2',AlertDialogDescription:'p',AlertDialogFooter:'footer',AlertDialogAction:'button'}));
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWSHost } from '/home/ubuntu/reports/v402/tests/WS/react-host';
const h=vi.hoisted(()=>({detect:vi.fn(),host:null as any,utils:null as any,reads:[] as any[],write:vi.fn(),cancel:vi.fn(),batchCancel:vi.fn(),preview:vi.fn(),create:vi.fn(),canvas:vi.fn(),pdfSave:vi.fn(),pdfImage:vi.fn(),progress:null as any,detail:null as any,upload:vi.fn(),toast:{success:vi.fn(),error:vi.fn(),info:vi.fn()}}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useId:()=>h.host.useId(),useState:(v:unknown)=>h.host.useState(v),useRef:(v:unknown)=>h.host.useRef(v),useEffect:(e:any,d:any)=>h.host.useEffect(e,d),useMemo:(f:any,d:any)=>h.host.useMemo(f,d),useCallback:(f:any,d:any)=>h.host.useMemo(()=>f,d),useSyncExternalStore:(_s:any,g:any)=>g()}));
vi.mock('../client/src/lib/trpc',()=>({trpc:{calculator:{detectRemoteArea:{useMutation:()=>({mutateAsync:h.detect})}},useUtils:()=>h.utils,auth:{emailVerifyStatus:{useQuery:()=>({data:{emailVerified:true}})}},shipments:{deliveryOptions:{useQuery:()=>({data:{configRevision:"a".repeat(64),manualOptions:[{id:"normal",areaName:"一般地區",label:"一般地區",level:"normal",fee:0,requiresConfirmation:false}]}})},preview:{useMutation:()=>({mutateAsync:h.preview,isPending:false})},create:{useMutation:()=>({mutateAsync:h.create,isPending:false})},listServiceItems:{useQuery:()=>({data:[]})},submitProof:{useMutation:()=>({mutateAsync:h.write})},cancel:{useMutation:()=>({mutate:h.cancel})},batchCancel:{useMutation:()=>({mutate:h.batchCancel})}},public:{getDisclaimer:{useQuery:()=>({data:{clauses:[]}})},setting:{useQuery:()=>({data:null})}},invoice:{},recipients:{create:{useMutation:()=>({mutateAsync:h.write})},update:{useMutation:()=>({mutateAsync:h.write})},delete:{useMutation:()=>({mutateAsync:h.write})}}}}));
vi.mock('html2canvas',()=>({default:h.canvas}));
vi.mock('jspdf',()=>({jsPDF:class {save=h.pdfSave;addImage=h.pdfImage;addPage=vi.fn();}}));
vi.mock('sonner',()=>({toast:h.toast}));
vi.mock('../client/src/components/ui/button',()=>({Button:(p:any)=><button {...p}/> }));
vi.mock('../client/src/components/ui/input',()=>({Input:'input'}));
vi.mock('../client/src/components/ui/label',()=>({Label:'label'}));
vi.mock('../client/src/components/ui/textarea',()=>({Textarea:'textarea'}));
vi.mock('../client/src/components/ui/card',()=>({Card:'section',CardContent:'div'}));
vi.mock('../client/src/components/RemoteDeliveryControls',()=>({RemoteDeliveryNotice:'RemoteDeliveryNotice'}));
vi.mock('../client/src/components/ui/dialog',()=>({Dialog:({open,children}:any)=>open?<div>{children}</div>:null,DialogContent:'div',DialogTitle:'h2',DialogHeader:'header',DialogFooter:'footer',DialogClose:'span',DialogTrigger:'span',DialogDescription:'p'}));
vi.mock('../client/src/components/ui/checkbox',()=>({Checkbox:'input'}));
vi.mock('../client/src/components/ui/slider',()=>({Slider:'input'}));
vi.mock('../client/src/components/PackagePhoto',()=>({PackagePhoto:'PackagePhoto',PackagePhotoGroups:'PackagePhotoGroups'}));
vi.mock('../client/src/components/SupportSummary',()=>({SupportSummary:'SupportSummary'}));
vi.mock('../client/src/components/completionUI',()=>({MemberShipmentCompletion:'MemberShipmentCompletion'}));
vi.mock('../client/src/components/SeaExpressShipmentPacking',()=>({SeaExpressShipmentSummary:'SeaExpressShipmentSummary',SeaExpressPendingCreate:'SeaExpressPendingCreate'}));
vi.mock('../client/src/components/RemoteAreaBadge',()=>({RemoteAreaBadge:'RemoteAreaBadge'}));
vi.mock('../client/src/components/UserDashboardLayout',()=>({default:({children}:any)=><div>{children}</div>}));
vi.mock('../client/src/contexts/LanguageContext',()=>({useLanguage:()=>({t:(s:string)=>s})}));
vi.mock('../client/src/hooks/useBillingCategoryLabel',()=>({useBillingCategoryLabel:()=>()=>''}));
vi.mock('../client/src/_core/hooks/useAuth',()=>({useAuth:()=>({user:{id:1}})}));
vi.mock('wouter',()=>({useSearch:()=>'',useLocation:()=>['/',vi.fn()]}));
import { AddressInput } from '../client/src/components/AddressInput';
import { CreateShipmentWizard } from '../client/src/pages/dashboard/Shipments';
import { resetWebSession } from '../client/src/lib/v402W0/session';
import { detectRemoteArea } from '../shared/remoteAreaDetector';
const config = {coveragePolicy: 'confirmed_only' as const, zones:[{id:'normal', label:'一般地區', level:'normal' as const, fee:0, zipCodes:['100','600'], areas:[]},{id:'water',label:'水里鄉',level:'remote_1' as const,fee:1800,zipCodes:['553'],areas:['水里鄉']}]};
const revision='a'.repeat(64);
const render=(element:any)=>h.host.render(element);
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const button=(nodes:any[],label:string)=>nodes.find((n:any)=>n.type==='button'&&JSON.stringify(n.props.children).includes(label));
const deferred=()=>{let resolve!:(v:any)=>void;const promise=new Promise<any>(r=>resolve=r);return {resolve,promise};};
beforeEach(async()=>{
 vi.useFakeTimers();h.host=createWSHost(); h.detect.mockReset().mockImplementation(async({address})=>({...detectRemoteArea(address,config),configRevision:revision}));
 h.preview.mockReset().mockResolvedValue({totalCost:450,availablePoints:0,packageCount:1,breakdown:{subtotal:450,surcharges:[],packages:[]},remoteDelivery:{configRevision:revision,requiresConfirmation:false}});
 h.create.mockReset();Object.values(h.toast).forEach(fn=>fn.mockReset());
 h.utils={packages:{list:{fetch:vi.fn(async()=>({data:[{id:1,status:'RECEIVED'}]})),invalidate:vi.fn()}},recipients:{list:{fetch:vi.fn(async()=>[])}},shipments:{list:{invalidate:vi.fn()}}};
 const events={addEventListener:vi.fn(),removeEventListener:vi.fn()};vi.stubGlobal('window',{...events,location:{origin:'http://localhost'}});vi.stubGlobal('document',{...events,visibilityState:'visible'});
 const store=new Map<string,string>();vi.stubGlobal('sessionStorage',{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)});await resetWebSession(1);
});
async function detect(element:any){render(element);await vi.advanceTimersByTimeAsync(610);await flush();return render(element);}
describe('V407 baseline true web AddressInput + hook',()=>{
 it.each(['台南市東區崇道路100號','嘉義市西區民生南路１２３號','３０００９１新竹市東區光復路二段一百零一號','５５３０１２南投縣水里鄉民權巷十二之三號二樓','３００－０９１ 新竹市東區光復路二段一百零二號七樓'])('完整地址輸入原文不變且 auto 確認可用：%s',async value=>{
  const cb=vi.fn();const element=<AddressInput shipmentDelivery value={value} onRemoteDetected={cb}/>;await detect(element);
  expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({resolutionStatus:'matched',remoteSelection:{source:'auto',address:value,expectedRevision:revision}}));
  expect(render(element).find((n:any)=>n.type==='textarea').props.value).toBe(value);
 });
 it('不完整地址即使行政區可判定仍不回傳確認',async()=>{const cb=vi.fn();await detect(<AddressInput shipmentDelivery value="臺北市中正區" onRemoteDetected={cb}/>);expect(cb).toHaveBeenLastCalledWith(null);});
 it('手動確認優先，地址 A→B→A 不得復活舊手動確認或晚到 auto',async()=>{
  const cb=vi.fn(), wait=deferred();let value='臺北市中正區重慶南路1號';const element=()=> <AddressInput shipmentDelivery value={value} onRemoteDetected={cb}/>;
  h.detect.mockReturnValue(wait.promise);await detect(element());let tree=render(element());tree.find((n:any)=>n.type==='select').props.onChange({target:{value:'normal'}});render(element());
  expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({remoteSelection:{source:'manual',address:value,optionId:'normal',expectedRevision:revision}}));
  wait.resolve({...detectRemoteArea(value,config),configRevision:revision});await flush();render(element());expect(cb.mock.calls.at(-1)?.[0]?.remoteSelection.source).toBe('manual');
  value='臺北市中正區重慶南路2號';render(element());value='臺北市中正區重慶南路1號';render(element());expect(cb).toHaveBeenLastCalledWith(null);
 });
});
describe('V407 baseline real CreateShipmentWizard -> actual address control -> preview',()=>{
 const element=()=> <CreateShipmentWizard initialPackageIds={[1]} disclaimerAgreedByUser onClose={()=>undefined}/>;
 async function ready(){render(element());await flush();for(const [label,value] of [['集運收件人姓名','離線收件人'],['集運收件人電話','0900000000'],['集運收件人身分證字號','A123456789']])render(element()).find((n:any)=>n.props['aria-label']===label).props.onChange({target:{value}});
 render(element()).find((n:any)=>n.type==='textarea'&&n.props.name==='address').props.onChange({target:{value:'台南市東區崇道路100號'}});await detect(element());return render(element());}
 it('完整地址確認後可以進入費用頁，傳遞地址與版本，不跳過 server 預覽',async()=>{button(await ready(),'預覽費用').props.onClick();await flush();expect(h.preview).toHaveBeenCalledWith(expect.objectContaining({shippingAddress:'台南市東區崇道路100號',expectedRemoteRevision:revision,remoteSelection:{source:'auto',address:'台南市東區崇道路100號',expectedRevision:revision}}));expect(button(render(element()),'確認集運')).toBeTruthy();});
 it('手動重新選區使舊費用請求失效，即使地址沒變',async()=>{const wait=deferred();h.preview.mockReturnValue(wait.promise);button(await ready(),'預覽費用').props.onClick();render(element()).find((n:any)=>n.type==='select'&&n.props['aria-label']==='手動選擇派送地區').props.onChange({target:{value:'normal'}});render(element());wait.resolve({totalCost:450,remoteDelivery:{configRevision:revision,requiresConfirmation:false}});await flush();expect(button(render(element()),'確認集運')).toBeUndefined();});
 it('地址改動立即使舊確認與費用失效，舊 preview 不落地',async()=>{const wait=deferred();h.preview.mockReturnValue(wait.promise);button(await ready(),'預覽費用').props.onClick();render(element()).find((n:any)=>n.type==='textarea'&&n.props.name==='address').props.onChange({target:{value:'嘉義市西區民生南路123號'}});render(element());wait.resolve({totalCost:450,remoteDelivery:{configRevision:revision,requiresConfirmation:false}});await flush();expect(button(render(element()),'確認集運')).toBeUndefined();expect(h.create).not.toHaveBeenCalled();});
});

describe('V407 actionable real preview failure and recovery',()=>{
 const element=()=> <CreateShipmentWizard initialPackageIds={[1]} disclaimerAgreedByUser onClose={()=>undefined}/>;
 async function ready(){render(element());await flush();for(const [label,value] of [['集運收件人姓名','隔離收件人'],['集運收件人電話','0900000000'],['集運收件人身分證字號','A123456789']])render(element()).find((n:any)=>n.props['aria-label']===label).props.onChange({target:{value}});
 render(element()).find((n:any)=>n.type==='textarea'&&n.props.name==='address').props.onChange({target:{value:'台南市東區崇道路100號'}});await detect(element());return render(element());}
 const alert=()=>render(element()).find((n:any)=>n.type==='section'&&n.props['aria-label']==='費用預覽尚未完成');
 it('missing evidence gives a persistent specific message and a separate supplement page; all input stays intact',async()=>{
  h.preview.mockRejectedValue({data:{code:'BAD_REQUEST'},message:'部分包裹尚未提供商品照片或商品連結，請先在包裹詳情補交資料，讓客服完成報關與計價確認後再建立集運單'});
  button(await ready(),'預覽費用').props.onClick();await flush();expect(h.toast.error.mock.calls.at(-1)?.[0]).toContain('商品照片或商品連結');expect(alert()).toBeTruthy();
  const link=render(element()).find((n:any)=>n.type==='a'&&n.props.children==='另開包裹頁補交資料');expect(link.props).toMatchObject({href:'/dashboard/packages',target:'_blank',rel:'noopener noreferrer'});
  expect(render(element()).find((n:any)=>n.props['aria-label']==='集運收件人姓名').props.value).toBe('隔離收件人');expect(render(element()).find((n:any)=>n.type==='textarea'&&n.props.name==='address').props.value).toBe('台南市東區崇道路100號');expect(h.create).not.toHaveBeenCalled();
 });
 it('package rejection can reread/reselect, return with input retained, and reach fees only after an explicit successful retry',async()=>{
  h.preview.mockRejectedValueOnce({data:{code:'BAD_REQUEST'},message:'部分包裹無法集運，請重新選擇'});
  button(await ready(),'預覽費用').props.onClick();await flush();expect(alert()).toBeTruthy();const calls=h.utils.packages.list.fetch.mock.calls.length;
  button(render(element()),'重新讀取並選擇包裹').props.onClick();await flush();expect(h.utils.packages.list.fetch.mock.calls.length).toBeGreaterThan(calls);expect(h.preview).toHaveBeenCalledOnce();
  button(render(element()),'下一步').props.onClick();render(element());expect(render(element()).find((n:any)=>n.props['aria-label']==='集運收件人電話').props.value).toBe('0900000000');await detect(element());
  button(render(element()),'預覽費用').props.onClick();await flush();expect(h.preview).toHaveBeenCalledTimes(2);expect(button(render(element()),'確認集運')).toBeTruthy();expect(alert()).toBeUndefined();expect(h.create).not.toHaveBeenCalled();
 });
 it('revision conflict offers address reconfirmation and keeps typed address',async()=>{
  h.preview.mockRejectedValue({data:{code:'CONFLICT'},message:'LOCAL_SECRET'});button(await ready(),'預覽費用').props.onClick();await flush();expect(alert()).toBeTruthy();expect(button(render(element()),'重新確認派送地區')).toBeTruthy();expect(h.toast.error.mock.calls.at(-1)?.[0]).not.toContain('LOCAL_SECRET');
  button(render(element()),'重新確認派送地區').props.onClick();render(element());expect(alert()).toBeUndefined();expect(render(element()).find((n:any)=>n.type==='textarea'&&n.props.name==='address').props.value).toBe('台南市東區崇道路100號');expect(h.preview).toHaveBeenCalledOnce();expect(h.create).not.toHaveBeenCalled();
 });
 it('a late failure for an edited address cannot overwrite the new form or show stale instructions',async()=>{
  let reject!:(reason:unknown)=>void;h.preview.mockReturnValue(new Promise((_resolve,r)=>{reject=r;}));button(await ready(),'預覽費用').props.onClick();render(element()).find((n:any)=>n.type==='textarea'&&n.props.name==='address').props.onChange({target:{value:'嘉義市西區民生南路123號'}});render(element());reject({data:{code:'BAD_REQUEST'},message:'找不到可集運的包裹'});await flush();expect(alert()).toBeUndefined();expect(h.toast.error).not.toHaveBeenCalled();expect(h.create).not.toHaveBeenCalled();
 });
 it('unknown schema/server text is not exposed and no automatic preview replay happens',async()=>{
  h.preview.mockRejectedValue({data:{code:'BAD_REQUEST'},message:'LOCAL_PRIVATE_SQL_DO_NOT_SHOW'});button(await ready(),'預覽費用').props.onClick();await flush();expect(alert()).toBeTruthy();expect(h.toast.error.mock.calls.at(-1)?.[0]).toContain('填寫內容已保留');expect(h.toast.error.mock.calls.at(-1)?.[0]).not.toContain('LOCAL_PRIVATE_SQL_DO_NOT_SHOW');await vi.advanceTimersByTimeAsync(10000);await flush();expect(h.preview).toHaveBeenCalledOnce();expect(h.create).not.toHaveBeenCalled();
 });
});
