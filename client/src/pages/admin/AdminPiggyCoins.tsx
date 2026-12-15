import { useState } from "react";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

type CandidateTask={id:string;activityId:string;status:string;url:string|null;evidence:string;periodsPaid:number;periods:number;nextDueAt:string|null};
/** Parent owns navigation/route and root router registration. No changes to legacy membership UI. */
export default function AdminPiggyCoins(){
 const api=(trpc as any).piggyCoins;
 const tasks=api.task.useQuery({admin:true},{retry:false});
 const rules=api.rules.useQuery(undefined,{retry:false});
 const [evidence,setEvidence]=useState("");
 const [config,setConfig]=useState("");
 const [pending,setPending]=useState<{requestId:string;operation:string;payload:any}|null>(null);
 const [receiptRequest,setReceiptRequest]=useState("");
 const receipt=api.task.useQuery({requestId:receiptRequest||"not-requested"},{enabled:!!receiptRequest,retry:false});
 const review=api.adminReview.useMutation({retry:false});
 const verify=api.adminVerifyDue.useMutation({retry:false});
 const save=api.adminSaveRules.useMutation({retry:false});
 const busy=review.isPending||verify.isPending||save.isPending;
 async function run(operation:"adminReview"|"adminVerifyDue"|"adminSaveRules",payload:any){
  if(pending)return toast.error("先查核上一筆收據，UNKNOWN 不可自動重發");
  const requestId=`admin-coins:${crypto.randomUUID()}`;const op={requestId,operation,payload};setPending(op);
  try{const result=await ({adminReview:review,adminVerifyDue:verify,adminSaveRules:save}[operation]).mutateAsync({...payload,requestId});if(result.state!=="CONFIRMED")throw Error("結果未確認");setPending(null);toast.success(`已確認收據 ${result.receiptId}`);await tasks.refetch();await rules.refetch();}
  catch(e){setReceiptRequest(requestId);toast.error(`${(e as Error).message}；保留原請求，請查核收據`);}
 }
 const rows:CandidateTask[]=tasks.data?.items??[];
 return <AdminDashboardLayout><div className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
  <header><h1 className="text-2xl font-bold">小豬幣管理</h1><p className="mt-2 text-sm text-muted-foreground">獨立 COIN_V1 候選帳：10幣折 NT$1，僅折抵，不與舊積分／可提款星星合併。</p></header>
  <Card><CardHeader><CardTitle>人工核實後發放</CardTitle></CardHeader><CardContent className="space-y-3">
   <p className="text-sm">Threads 每篇1000幣×3期、小紅書1000幣×6期。每月須重新人工核實有效才發一期，沒有自動社群監測或外部排程。刪文只停後續，不追扣已發。</p>
   <label className="block text-sm font-medium" htmlFor="coin-evidence">管理核實證據／理由（所有核實必填）</label><Textarea id="coin-evidence" value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="外部人工查驗的時間、內容及證據；系統不自行抓取貼文網址" />
   {tasks.isLoading&&<p>讀取中…</p>}{tasks.error&&<p role="alert" className="text-red-700">{tasks.error.message}</p>}
   {rows.length===0&&!tasks.isLoading&&<p className="text-muted-foreground">目前沒有任務資料。</p>}
   {rows.map(row=><section key={row.id} className="rounded-xl border p-4 space-y-2">
    <div className="font-semibold">{row.activityId} · {row.status}</div><p className="text-sm break-all">{row.id}</p>
    {row.url&&<a href={row.url} target="_blank" rel="noopener noreferrer" className="underline text-sm break-all">人工開啟核實原貼文</a>}
    <p className="text-sm whitespace-pre-wrap">{row.evidence}</p><p className="text-sm">已發 {row.periodsPaid}/{row.periods} 期 · 下期 {row.nextDueAt??"—"}</p>
    <div className="flex flex-wrap gap-2">
     {row.status==="PENDING"&&<><Button disabled={busy||!!pending||evidence.trim().length<3} onClick={()=>run("adminReview",{submissionId:row.id,decision:"APPROVE",evidence})}>核實通過／發首期</Button><Button variant="outline" disabled={busy||!!pending||evidence.trim().length<3} onClick={()=>run("adminReview",{submissionId:row.id,decision:"REJECT",evidence})}>拒絕</Button></>}
     {row.status==="ACTIVE"&&<><Button disabled={busy||!!pending||evidence.trim().length<3||!row.nextDueAt||Date.parse(row.nextDueAt)>Date.now()} onClick={()=>run("adminVerifyDue",{submissionId:row.id,valid:true,evidence})}>本期重新核實並發放</Button><Button variant="outline" disabled={busy||!!pending||evidence.trim().length<3} onClick={()=>run("adminVerifyDue",{submissionId:row.id,valid:false,evidence})}>已刪文／停止後續</Button></>}
    </div>
   </section>)}
  </CardContent></Card>
  {pending&&<Card className="border-amber-500"><CardHeader><CardTitle>結果待查核，禁止自動重送</CardTitle></CardHeader><CardContent className="space-y-2"><p className="break-all text-sm">{pending.requestId}</p><Button variant="outline" onClick={()=>{setReceiptRequest(pending.requestId);void receipt.refetch();}}>查詢原請求收據</Button><p className="text-sm">{receipt.data?.state??"UNKNOWN"}；查無收據不等於操作失敗。</p>{receipt.data?.state==="CONFIRMED"&&<Button onClick={()=>{setPending(null);void tasks.refetch();void rules.refetch();}}>已核對確認收據，解除操作鎖</Button>}<pre className="text-xs overflow-auto">{receipt.data?JSON.stringify(receipt.data,null,2):""}</pre></CardContent></Card>}
  <Card><CardHeader><CardTitle>版本化規則與候選目錄</CardTitle></CardHeader><CardContent className="space-y-3">
   <p className="text-sm">目前版本 {rules.data?.revision??"—"} · {rules.data?.enabled?"已啟用":"未啟用"}。首次生效時間不可回溯，設定關閉不撤銷已核准來源。未核實任務只可配置核實事件，不復活封存功能。</p>
   <Button variant="outline" disabled={!rules.data} onClick={()=>setConfig(JSON.stringify({expectedRevision:rules.data.revision,enabled:rules.data.enabled,effectiveAt:rules.data.effectiveAt,activities:rules.data.activities},null,2))}>載入目前設定到編輯器</Button>
   <label htmlFor="coin-config" className="block text-sm font-medium">候選設定 JSON（正式環境未部署前不生效）</label><Textarea id="coin-config" value={config} onChange={e=>setConfig(e.target.value)} className="min-h-80 font-mono text-xs" />
   <Button disabled={busy||!!pending||!config.trim()} onClick={()=>{try{void run("adminSaveRules",JSON.parse(config));}catch{toast.error("JSON 格式錯誤");}}}>保存候選規則</Button>
   <p className="text-sm">暱稱500／許願600／延倉30、60、180天對應30、60、180幣是停用候選：未接真履約不開放。原免費客服不收幣。券與商業優惠只取較優，不重複疊加。</p>
  </CardContent></Card>
 </div></AdminDashboardLayout>;
}
