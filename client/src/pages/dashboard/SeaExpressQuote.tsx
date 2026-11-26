import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import {PrivateWarehousePhoto} from '@/components/warehouseOperations/PrivateWarehousePhoto';
import {useEffect,useState} from "react";
import {useAuth} from "@/_core/hooks/useAuth";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import {warehouseTrpc} from "@/components/warehouseOperations/trpc";
import {useWarehouseOperation} from "@/components/warehouseOperations/useOperation";
import {SeaQuoteCard,RemoteOperationsCard,InspectionSnapshotCard} from "@/components/warehouseOperations/Presentation";
import {useWarehouseQueryIsolation} from "@/components/warehouseOperations/useQueryIsolation";
import {Button} from "@/components/ui/button";
import {warehouseStatusLabel} from '@/lib/warehouseUi';
import {formatWarehouseMoney} from "@shared/warehouseOperations";
export default function SeaExpressQuote() {
 useWarehouseQueryIsolation();
 const auth=useAuth(),id=Number(new URLSearchParams(window.location.search).get("shipmentId"));
 return <UserDashboardLayout>{auth.loading?<p>核對登入中…</p>:!auth.user?<p>請先登入，只可核對本人的報價。</p>:!Number.isSafeInteger(id)||id<1?<p>集運單識別無效。</p>:<QuoteContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} id={id} accountId={auth.user.id}/>}</UserDashboardLayout>;
}
function QuoteContent({id,accountId}:{id:number;accountId:number}) {
 const query=warehouseTrpc.warehouseOperations.getMyDetail.useQuery({shipmentId:id}),config=warehouseTrpc.warehouseOperations.getConfig.useQuery();
 const accept=warehouseTrpc.warehouseOperations.acceptQuote.useMutation(),authorize=warehouseTrpc.warehouseOperations.authorizeInspection.useMutation();
 const op=useWarehouseOperation(accountId),[checked,setChecked]=useState(false),[authorized,setAuthorized]=useState(false);
 const data=query.data,q=data?.quote;
 useEffect(()=>{setChecked(false);},[q?.digest]);
 return <main className="feature-page space-y-6"><FeatureHero title="海快報價確認" description="請先核對倉庫量好的外箱與費用，再勾選接受這一版。還沒核價就不用付款；報價通知不等於你已同意，也不代表已核款。"><a href={`/dashboard/shipments?shipmentId=${id}`}>返回原單</a></FeatureHero>
 {query.isLoading?<p>讀取本人資料中…</p>:query.error?<p role="alert">{query.error.message}，未知不是零元。</p>:data?<><RemoteOperationsCard value={data.remote}/>{data.inspection?<><InspectionSnapshotCard value={data.inspection}/>{data.tasks.map(t=><section className="feature-panel space-y-3" key={t.packageId}><p>原包 {t.packageId}：{warehouseStatusLabel(t.status)} · {t.exceptionReason??""}</p>{Array.from(new Set([...t.beforePhotoRefs,...t.itemPhotoRefs,...t.afterPhotoRefs])).map(ref=><PrivateWarehousePhoto key={ref} shipmentId={id} photoRef={ref}/>)}</section>)}</>:!q&&config.data?.inspectionEnabled?<section className="feature-panel space-y-4"><h2>可選開箱驗貨（每原始包裹）</h2><p>{config.data.inspectionTerms}</p><p>{data.sourcePackageIds.length} 原包 × {formatWarehouseMoney(config.data.inspectionUnitMoneyCents)}；伺服器重算去重，不按外箱。</p><label><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/> 我明示授權按本條款開箱、照片核對與重封</label><Button disabled={!authorized||!!op.pending} onClick={()=>void op.send("INSPECTION",key=>authorize.mutateAsync({operationKey:key,shipmentId:id,expectedRevision:data.shipmentRevision,packageIds:data.sourcePackageIds,expectedConfigRevision:config.data!.revision,termsVersion:config.data!.inspectionTermsVersion,authorized:true})).then(r=>{if(r)void query.refetch();})}>保存開箱授權快照</Button></section>:null}
 {q?<><SeaQuoteCard quote={q}/>{q.state==="AWAITING_ACCEPTANCE"?<div className="feature-control-group"><label className="block"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> 我已核對並明示接受第{q.quoteRevision}版最終外箱規格與 {formatWarehouseMoney(q.totalMoneyCents)} 應付費用</label><Button disabled={!checked||!!op.pending||Date.parse(q.expiresAt)<=Date.now()} onClick={()=>void op.send("ACCEPT",key=>accept.mutateAsync({operationKey:key,shipmentId:id,expectedRevision:data.shipmentRevision,quoteRevision:q.quoteRevision,digest:q.digest,explicitlyAccepted:true})).then(r=>{if(r){setChecked(false);void query.refetch();}})}>接受本版，建立待付款</Button></div>:q.state==="ACCEPTED"?<a href={`/dashboard/shipments?shipmentId=${id}`}>已接受，返回原單付款／憑證頁</a>:<p>舊報價已失效，請重查最新版。</p>}</>:<FeatureEmpty><p>待倉庫實測與報價，費用尚未核定，不能付款。</p></FeatureEmpty>}</>:<p>資料未知。</p>}
 {op.message&&<p role="status">{op.message}</p>}{op.pending&&<div><code>{op.pending.operationKey}</code><Button onClick={()=>void op.recover().then(()=>query.refetch())}>只查原操作收據</Button></div>}
 </main>;
}
