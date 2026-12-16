import { UiText } from "@/components/UiText";
import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";

export function PurchaseDetail({orderId,management=false}:{orderId:number;management?:boolean}) {
  const client=trpc.useUtils().client,scope=useRef(getWebSession()).current,lock=useRef(false);
  const [text,setText]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  async function open(share:boolean) {
    if(lock.current||!isCurrentWebSession(scope))return;lock.current=true;setBusy(true);setText("");setMessage("");
    try {
      const data=management ? await client.mallAdmin.purchaseDetail.query({id:orderId}) : await client.mall.purchaseDetail.query({orderId});
      if(!isCurrentWebSession(scope))return;
      if(data.version!==1||data.orderId!==orderId||data.fileName!==`mall-${orderId}-purchase-detail.txt`||data.mimeType!=="text/plain"||typeof data.text!=="string"||!data.text.trim())throw Error("購買明細資料不一致");
      setText(data.text);
      const file=new File(["\uFEFF",data.text],data.fileName,{type:"text/plain;charset=utf-8"});
      if(share && navigator.canShare?.({files:[file]})) {await navigator.share({files:[file],title:"商城購買明細"});}
      else {const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download=data.fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
      if(isCurrentWebSession(scope))setMessage(share ? "已開啟分享／下載購買明細，請確認分享對象。" : "已下載原快照購買明細。");
    } catch {if(isCurrentWebSession(scope))setMessage("明細暫時無法取得或已取消分享，請重新讀取原訂單。");}
    finally {lock.current=false;if(isCurrentWebSession(scope))setBusy(false);}
  }
  if(!isCurrentWebSession(scope))return null;
  return <section className="space-y-3 rounded-xl border p-4" aria-label="購買明細附件"><h3>購買明細／對帳附件</h3><p><UiText id="copy.242a47bc80a6edc9364c" fallback={"從原快照取得規格、數量、單價、配送、折抵與含費實付；非發票，不改寫已開立內容。附件含私人收件資料，請確認分享對象。"} /></p><div className="flex flex-wrap gap-3"><Button variant="outline" disabled={busy} onClick={()=>void open(false)}>下載購買明細</Button><Button variant="outline" disabled={busy} onClick={()=>void open(true)}>分享購買明細</Button></div>{text && <details><summary>核對原明細文字</summary><pre className="whitespace-pre-wrap break-words text-sm">{text}</pre></details>}{message && <p role="status">{message}</p>}</section>;
}
