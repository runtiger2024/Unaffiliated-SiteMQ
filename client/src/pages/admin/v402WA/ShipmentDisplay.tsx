import { UiText } from "@/components/UiText";
import { formatShipmentInstant } from '@shared/shipmentFreshness';
import { shipmentPublicReasonCodes, shipmentPublicReasonCopy, validateShipmentPublicReason, type ShipmentPublicReasonCode } from '@shared/shipmentCustomerGuidance';
export function ShipmentFreshness({row,showLogistics=true}:{row:unknown;showLogistics?:boolean}) {
  const evidence=(row??{}) as {logisticsLastChangedAt?:unknown;dataReadAt?:unknown;logisticsLastChangeKind?:unknown};
  return <div className="text-xs space-y-1">{showLogistics&&<p>物流最後異動：{formatShipmentInstant(evidence.logisticsLastChangedAt)??'未提供'}{evidence.logisticsLastChangeKind==='CONFIRM_COMPLETE'?'（已確認收貨）':''}</p>}<p>資料讀取：{formatShipmentInstant(evidence.dataReadAt)??'尚未確認讀取時間'}</p><p><UiText id="copy.537874a598feac90b31d" fallback={"依已記錄物流異動顯示；讀取時間不代表物流發生時間。"} /></p></div>;
}
export function PublicReasonSelect({status,value,onChange}:{status:string;value:ShipmentPublicReasonCode|'';onChange:(value:ShipmentPublicReasonCode|'')=>void}) {
  const choices=shipmentPublicReasonCodes.filter(code=>{try{return !!validateShipmentPublicReason(code,status);}catch{return false;}});
  return <label className="block text-sm"><UiText id="copy.4e3faa0801a42a9b5257" fallback={"客戶可見原因（可不填，不由內部備註推定）"} /><select aria-label="客戶可見物流原因" value={value} onChange={e=>onChange(e.target.value as ShipmentPublicReasonCode|'')}><option value="">未提供公開原因</option>{choices.map(code=><option key={code} value={code}>{shipmentPublicReasonCopy[code]}</option>)}</select>{value&&<p>客戶預覽：{shipmentPublicReasonCopy[value]}</p>}</label>;
}
