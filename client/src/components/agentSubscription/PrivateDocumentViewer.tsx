import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { privacyTrpc } from "./privacyTrpc";
import { ReadNotice } from "./Presentation";
export function PrivateDocumentViewer({ documentId,onConfirmedRead }: { documentId: string;onConfirmedRead?:(documentId:string)=>void }) {
  const issue=privacyTrpc.privateVerification.issueDocumentReadAccess.useMutation({retry:false,gcTime:0}),read=privacyTrpc.privateVerification.readDocument.useMutation({retry:false,gcTime:0});
  const [reason,setReason]=useState(""),[value,setValue]=useState<{url:string;mime:string}|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const live=useRef(true),url=useRef<string|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  function close(){if(url.current)URL.revokeObjectURL(url.current);url.current=null;if(timer.current)clearTimeout(timer.current);timer.current=null;setValue(null);}
  useEffect(()=>{live.current=true;return()=>{live.current=false;if(url.current)URL.revokeObjectURL(url.current);if(timer.current)clearTimeout(timer.current);};},[documentId]);
  async function open(){if(busy||!reason.trim())return;setBusy(true);setError("");close();try{const grant=await issue.mutateAsync({documentId,reason:reason.trim()}),v=await read.mutateAsync({token:grant.token});if(!live.current)return;const remaining=Date.parse(v.expiresAt)-Date.now();if(v.cacheControl!=="no-store"||!Number.isFinite(remaining)||remaining<=0||!['image/jpeg','image/png','application/pdf'].includes(v.mimeType))throw new Error();const bytes=Uint8Array.from(atob(v.base64),c=>c.charCodeAt(0));const objectURL=URL.createObjectURL(new Blob([bytes],{type:v.mimeType}));url.current=objectURL;setValue({url:objectURL,mime:v.mimeType});timer.current=setTimeout(close,Math.min(remaining,60000));onConfirmedRead?.(documentId);}catch{if(live.current)setError("私有文件存取未授權、未配置或已到期。未讀取原圖，不可據此核准。");}finally{issue.reset();read.reset();if(live.current)setBusy(false);}}
  return <div className="space-y-2"><label className="text-sm">影像存取原因（留稽核）<Input value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label><Button size="sm" variant="outline" disabled={busy||!reason.trim()} onClick={()=>void open()}><UiText id="copy.d5d6c1103934cd2af94c" fallback={"授權讀取本次申請的私有文件"} /></Button>{error&&<ReadNotice>{error}</ReadNotice>}{value&&<div role="dialog" aria-label="限時私有文件審核" className="space-y-2 rounded-xl border bg-white p-3"><p className="text-xs">限時授權，禁止下載、相簿保存及永久快取；關閉即釋放影像。</p>{value.mime==="application/pdf"?<object data={value.url} type="application/pdf" className="h-96 w-full" aria-label="私有文件 PDF"/>:<img src={value.url} alt="本次申請的私有審核文件" className="max-h-96 max-w-full object-contain"/>}<Button size="sm" variant="outline" onClick={close}>關閉並清除影像</Button></div>}</div>;
}
