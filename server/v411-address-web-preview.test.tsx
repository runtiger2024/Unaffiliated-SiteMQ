import React from 'react';
import fs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWSHost } from '/home/ubuntu/reports/v402/tests/WS/react-host';
const h=vi.hoisted(()=>({detect:vi.fn(),deliveryOptions:null as any,refetchOptions:vi.fn(),host:null as any,utils:null as any,reads:[] as any[],write:vi.fn(),cancel:vi.fn(),batchCancel:vi.fn(),preview:vi.fn(),create:vi.fn(),canvas:vi.fn(),pdfSave:vi.fn(),pdfImage:vi.fn(),progress:null as any,detail:null as any,upload:vi.fn(),toast:{success:vi.fn(),error:vi.fn(),info:vi.fn()}}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useId:()=>h.host.useId(),useState:(v:unknown)=>h.host.useState(v),useRef:(v:unknown)=>h.host.useRef(v),useEffect:(e:any,d:any)=>h.host.useEffect(e,d),useMemo:(f:any,d:any)=>h.host.useMemo(f,d),useCallback:(f:any,d:any)=>h.host.useMemo(()=>f,d),useSyncExternalStore:(_s:any,g:any)=>g()}));
vi.mock('../client/src/lib/trpc',()=>({trpc:{calculator:{detectRemoteArea:{useMutation:()=>({mutateAsync:h.detect})}},useUtils:()=>h.utils,auth:{emailVerifyStatus:{useQuery:()=>({data:{emailVerified:true}})}},shipments:{deliveryOptions:{useQuery:()=>({data:h.deliveryOptions,refetch:h.refetchOptions})},preview:{useMutation:()=>({mutateAsync:h.preview,isPending:false})},create:{useMutation:()=>({mutateAsync:h.create,isPending:false})},listServiceItems:{useQuery:()=>({data:[]})},submitProof:{useMutation:()=>({mutateAsync:h.write})},cancel:{useMutation:()=>({mutate:h.cancel})},batchCancel:{useMutation:()=>({mutate:h.batchCancel})}},public:{getDisclaimer:{useQuery:()=>({data:{clauses:[]}})},setting:{useQuery:()=>({data:null})}},invoice:{},recipients:{create:{useMutation:()=>({mutateAsync:h.write})},update:{useMutation:()=>({mutateAsync:h.write})},delete:{useMutation:()=>({mutateAsync:h.write})}}}}));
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
vi.mock('../client/src/components/ui/alert-dialog',()=>({AlertDialog:({open,children}:any)=>open?<div>{children}</div>:null,AlertDialogContent:'div',AlertDialogHeader:'header',AlertDialogTitle:'h2',AlertDialogDescription:'p',AlertDialogFooter:'footer',AlertDialogAction:'button',AlertDialogCancel:'button'}));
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
const config={zones:[{id:'synthetic-taitung',label:'台東市',level:'remote_2' as const,fee:7000,zipCodes:['950'],areas:['台東市']}],warnings:[]};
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

describe('V411 synthetic abbreviated Taitung true Web preview and CAS recovery',()=>{
 const address='臺東市仁五街九百零七號';
 const revisionB='b'.repeat(64);
 const taiId='zone:7000:area:taitung';
 function setup(){
  h.deliveryOptions={configRevision:revision,manualOptions:[{id:'normal',areaName:'一般地區',label:'一般地區',level:'normal',fee:0,requiresConfirmation:false},{id:taiId,areaName:'台東市',label:'台東市',level:'remote_2',fee:7000,requiresConfirmation:false}]};
  h.refetchOptions.mockReset().mockImplementation(async()=>({data:h.deliveryOptions}));
 }
 function manual(nodes:any[],id=taiId){nodes.find((n:any)=>n.type==='select'&&n.props['aria-label']==='手動選擇派送地區').props.onChange({target:{value:id}});}
 it('current actual Taitung configuration produces a confirmed positive auto fee, not zero',async()=>{
  setup();const cb=vi.fn();const el=<AddressInput shipmentDelivery value={address} onRemoteDetected={cb}/>;await detect(el);
  expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({fee:7000,isRemote:true,level:'remote_2',remoteSelection:{source:'auto',address,expectedRevision:revision}}));
 });
 it('manual selection is invalidated immediately when loaded option revision changes; no old fee or zero confirmation escapes',async()=>{
  setup();const cb=vi.fn();const el=<AddressInput shipmentDelivery value={address} onRemoteDetected={cb}/>;await detect(el);manual(render(el));render(el);
  expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({fee:7000,configRevision:revision,remoteSelection:expect.objectContaining({source:'manual',expectedRevision:revision})}));
  cb.mockClear();h.deliveryOptions={...h.deliveryOptions,configRevision:revisionB};render(el);
  expect(cb).toHaveBeenLastCalledWith(null);
  expect(cb.mock.calls.every((c:any[])=>c[0]===null)).toBe(true);
 });
 it('reconfirm reloads current manual options as well as automatic detection; failed reload is not an unhandled rejection or zero fee',async()=>{
  setup();const cb=vi.fn();const el=<AddressInput shipmentDelivery value={address} onRemoteDetected={cb}/>;await detect(el);manual(render(el));render(el);h.refetchOptions.mockRejectedValueOnce(new Error('offline fixture'));
  button(render(el),'重新判別地址').props.onClick();await flush();render(el);
  expect(h.refetchOptions).toHaveBeenCalledOnce();expect(cb).toHaveBeenLastCalledWith(null);
  await detect(el);expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({fee:7000,remoteSelection:expect.objectContaining({source:'auto'})}));
 });
 it('the true wizard sends Taitung positive fee and exact revision through preview, without a create write',async()=>{
  setup();const el=<CreateShipmentWizard initialPackageIds={[1]} disclaimerAgreedByUser onClose={()=>undefined}/>;render(el);await flush();
  for(const [label,value] of [['集運收件人姓名','本機測試'],['集運收件人電話','0900000000'],['集運收件人身分證字號','A123456789']])render(el).find((n:any)=>n.props['aria-label']===label).props.onChange({target:{value}});
  render(el).find((n:any)=>n.type==='textarea'&&n.props.name==='address').props.onChange({target:{value:address}});await detect(el);
  const btn=button(render(el),'預覽費用');expect(btn.props.disabled).toBe(false);btn.props.onClick();await flush();
  expect(h.preview).toHaveBeenCalledWith(expect.objectContaining({shippingAddress:address,deliveryLocationRate:7000,expectedRemoteRevision:revision,remoteSelection:{source:'auto',address,expectedRevision:revision}}));expect(button(render(el),'確認集運')).toBeTruthy();expect(h.create).not.toHaveBeenCalled();
 });
});
