import { useEffect, useRef, useState } from "react";
import type { WarehouseReceipt } from "@shared/warehouseOperations";
import { warehouseUiMessage } from "@/lib/warehouseUi";
import { warehouseTrpc } from "./trpc";
export function useWarehouseOperation(accountId: number, admin = false) {
 const utils = warehouseTrpc.useUtils(), alive = useRef(true);
 const storageKey = `warehouse_operation_v1_${accountId}_${admin ? "admin" : "member"}`;
 const [pending, setPending] = useState<{operationKey:string;kind:WarehouseReceipt["kind"]}|null>(() => { try { const v = sessionStorage.getItem(storageKey); return v ? JSON.parse(v) : null; } catch { return {operationKey:"UNREADABLE_OPERATION",kind:"ACCEPT"}; } });
 const [message,setMessage] = useState("");
 useEffect(() => { alive.current=true;return () => {alive.current=false;}; },[]);
 function clear() { sessionStorage.removeItem(storageKey); if(alive.current)setPending(null); }
 return { pending, message,
  async send<T>(kind: WarehouseReceipt["kind"], build: (key:string) => Promise<WarehouseReceipt<T>>) {
   if(pending || sessionStorage.getItem(storageKey) || !globalThis.crypto?.randomUUID) {setMessage("上次操作尚待確認，請查詢結果，不要重送。");return;}
   const row={operationKey:`warehouse_${crypto.randomUUID()}`,kind};
   try {sessionStorage.setItem(storageKey,JSON.stringify(row));if(sessionStorage.getItem(storageKey)!==JSON.stringify(row))throw new Error("無法保留操作紀錄");setPending(row);}catch{setMessage("無法保留操作紀錄，尚未送出。請確認瀏覽器儲存功能。");return;}
   try {const r=await build(row.operationKey); if(!alive.current)return;if(r.state!=="CONFIRMED"||r.operationKey!==row.operationKey)throw new Error("操作結果待確認");clear();setMessage("已確認保存；不代表核款、送達或客戶已同意。");return r;}catch(e){if(alive.current)setMessage(`${warehouseUiMessage(e,"操作結果待確認")}；請查詢上次操作結果，不要重送。`);}
  },
  async recover() {if(!pending)return;try {const r=admin?await utils.client.warehouseOperations.adminGetOperationReceipt.query(pending):await utils.client.warehouseOperations.getOperationReceipt.query(pending);if(!alive.current)return;if(r.state==="CONFIRMED"){clear();setMessage("上次操作已確認保存，請重新讀取資料。");}else setMessage("結果尚未確認，不能當作失敗重送，請客服核對。");}catch(e){if(alive.current)setMessage(warehouseUiMessage(e,"暫時無法確認上次操作結果，請客服核對，不要重送。"));}}
 };
}
