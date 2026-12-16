import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import {PrivateWarehousePhoto} from '@/components/warehouseOperations/PrivateWarehousePhoto';
import {useEffect,useState} from "react";
import {useAuth} from "@/_core/hooks/useAuth";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import {warehouseTrpc} from "@/components/warehouseOperations/trpc";
import {useWarehouseOperation} from "@/components/warehouseOperations/useOperation";
import {SeaQuoteCard,RemoteOperationsCard,InspectionSnapshotCard} from "@/components/warehouseOperations/Presentation";
import {useWarehouseQueryIsolation} from "@/components/warehouseOperations/useQueryIsolation";
import {trpc} from "@/lib/trpc";
import {Button} from "@/components/ui/button";
import {warehouseStatusLabel} from '@/lib/warehouseUi';
import {formatWarehouseMoney} from "@shared/warehouseOperations";
export default function SeaExpressQuote() {
 useWarehouseQueryIsolation();
 const auth=useAuth(),id=Number(new URLSearchParams(window.location.search).get("shipmentId"));
 return <UserDashboardLayout>{auth.loading?<p>核對登入中…</p>:!auth.user?<p><UiText id="copy.3a81865b2a851137ce3c" fallback={"請先登入，只可核對本人的報價。"} /></p>:!Number.isSafeInteger(id)||id<1?<MyWarehouseOrders />:<QuoteContent key={`${auth.user.id}:${auth.sessionScope.epoch}`} id={id} accountId={auth.user.id}/>}</UserDashboardLayout>;
}
function QuoteContent({id,accountId}:{id:number;accountId:number}) {
 const query=warehouseTrpc.warehouseOperations.getMyDetail.useQuery({shipmentId:id}),config=warehouseTrpc.warehouseOperations.getConfig.useQuery();
 const accept=warehouseTrpc.warehouseOperations.acceptQuote.useMutation(),authorize=warehouseTrpc.warehouseOperations.authorizeInspection.useMutation();
 const op=useWarehouseOperation(accountId),[checked,setChecked]=useState(false),[authorized,setAuthorized]=useState(false);
 const data=query.data,q=data?.quote;
 useEffect(()=>{setChecked(false);},[q?.digest]);
 return <main className="feature-page space-y-6"><FeatureHero title="海快報價確認" description={<UiText id="copy.ba94f6f655706cb6aef3" fallback={"請先核對倉庫量好的外箱與費用，再勾選接受這一版。還沒核價就不用付款；報價通知不等於你已同意，也不代表已核款。"} />}><a href={`/dashboard/shipments?shipmentId=${id}`}>返回原單</a></FeatureHero>
 {query.isLoading?<p>讀取本人資料中…</p>:query.error?<p role="alert">{query.error.message}，未知不是零元。</p>:data?<><h2>{data.shipmentNo??"原集運單"}</h2>{data.blockedReason&&<p role="alert">{data.blockedReason}</p>}<RemoteOperationsCard value={data.remote}/>{data.inspection?<><InspectionSnapshotCard value={data.inspection}/>{data.tasks.map(t=><section className="feature-panel space-y-3" key={t.packageId}><p>原包 {t.packageId}：{warehouseStatusLabel(t.status)} · {t.exceptionReason??""}</p>{Array.from(new Set([...t.beforePhotoRefs,...t.itemPhotoRefs,...t.afterPhotoRefs])).map(ref=><PrivateWarehousePhoto key={ref} shipmentId={id} photoRef={ref}/>)}</section>)}</>:!q&&config.data?.inspectionEnabled?<section className="feature-panel space-y-4"><h2><UiText id="copy.935dc3fbb74c1a760566" fallback={"可選開箱驗貨（每原始包裹）"} /></h2><p>{config.data.inspectionTerms}</p><p>{data.sourcePackageIds.length} 原包 × {formatWarehouseMoney(config.data.inspectionUnitMoneyCents)}<UiText id="copy.0358003d26ae86e24c0c" fallback={"；伺服器重算去重，不按外箱。"} /></p><label className="customer-choice"><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/><UiText id="copy.99e16468164c5a43a265" fallback={"我明示授權按本條款開箱、照片核對與重封"} /></label><Button disabled={!authorized||!!op.pending||data.canEdit===false} onClick={()=>void op.send("INSPECTION",key=>authorize.mutateAsync({operationKey:key,shipmentId:id,expectedRevision:data.shipmentRevision,packageIds:data.sourcePackageIds,expectedConfigRevision:config.data!.revision,termsVersion:config.data!.inspectionTermsVersion,authorized:true})).then(r=>{if(r)void query.refetch();})}>保存開箱授權快照</Button></section>:null}
 {q?<><SeaQuoteCard quote={q}/>{q.state==="AWAITING_ACCEPTANCE"?<div className="feature-control-group"><label className="customer-choice block"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> 我已核對並明示接受第{q.quoteRevision}版最終外箱規格與 {formatWarehouseMoney(q.totalMoneyCents)} 應付費用</label><Button disabled={!checked||!!op.pending||Date.parse(q.expiresAt)<=Date.now()} onClick={()=>void op.send("ACCEPT",key=>accept.mutateAsync({operationKey:key,shipmentId:id,expectedRevision:data.shipmentRevision,quoteRevision:q.quoteRevision,digest:q.digest,explicitlyAccepted:true})).then(r=>{if(r){setChecked(false);void query.refetch();}})}>接受本版，建立待付款</Button></div>:q.state==="ACCEPTED"?<a href={`/dashboard/shipments?shipmentId=${id}`}><UiText id="copy.41182d3c4643e104ca11" fallback={"已接受，返回原單付款／憑證頁"} /></a>:<p><UiText id="copy.080db6e6e5684c8e27dc" fallback={"舊報價已失效，請重查最新版。"} /></p>}</>:<FeatureEmpty><p><UiText id="copy.dc0c42a6cf6cebd0b94a" fallback={"待倉庫實測與報價，費用尚未核定，不能付款。"} /></p></FeatureEmpty>}</>:<p>資料未知。</p>}
 {op.message&&<p role="status">{op.message}</p>}{op.pending&&<div><code>{op.pending.operationKey}</code><Button onClick={()=>void op.recover().then(()=>query.refetch())}>只查原操作收據</Button></div>}
 </main>;
}

export function MyWarehouseOrders(){const [page,setPage]=useState(1);const list=trpc.shipments.list.useQuery({page,limit:20,sort:"created_desc"});return <main className="feature-page space-y-6"><FeatureHero title="我的海快報價與驗貨" description={<UiText id="copy.b35fb78fbf869a030b01" fallback={"選擇本人的原集運單，查看開箱進度、照片與最新版海快報價；不需輸入資料ID。"} />}/>{list.isLoading?<p>讀取本人原單中…</p>:list.error?<p role="alert">{list.error.message}</p>:list.data?.data.length?list.data.data.map(s=><section className="feature-panel p-4" key={s.id}><h2>{s.shipmentNo??"原單號待確認"}</h2><p>{s.totalCost===null?"待核價，不付款":`原單費用 NT$${s.totalCost}`}</p><a href={`/dashboard/sea-express-quote?shipmentId=${s.id}`}>查看本單報價／開箱驗貨</a></section>):<FeatureEmpty><p>目前沒有本人的集運單。</p></FeatureEmpty>}<div className="flex gap-3"><Button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>上一頁</Button><Button disabled={!list.data || page*20>=list.data.total} onClick={()=>setPage(p=>p+1)}>下一頁</Button></div></main>;}
