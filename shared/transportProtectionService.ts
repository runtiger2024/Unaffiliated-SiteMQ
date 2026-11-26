export const TRANSPORT_PROTECTION_SETTING = 'transport_protection_service_config';
export type TransportProtectionConfig = {
  version:1;serviceItemId:number;rateBps:number;basis:'BASIC_FREIGHT';rounding:'TWD_HALF_UP';termsVersion:string;termsText:string;
};
export type TransportProtectionSelection = {kind:'TRANSPORT_PROTECTION_V1';config:TransportProtectionConfig};
export type TransportProtectionSnapshot = TransportProtectionSelection & {name:string;baseMoneyCents:number;feeMoneyCents:number};
const record=(value:unknown):Record<string,unknown>|null=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
function exactKeys(value:Record<string,unknown>,keys:readonly string[]):boolean{return Object.keys(value).length===keys.length&&keys.every(key=>Object.prototype.hasOwnProperty.call(value,key));}
function text(value:unknown,max:number):string|null{return typeof value==='string'&&value.trim().length>0&&value.trim().length<=max?value.trim():null;}
function parseConfig(raw:unknown):TransportProtectionConfig|null {
 const value=record(raw);if(!value||!exactKeys(value,['version','serviceItemId','rateBps','basis','rounding','termsVersion','termsText']))return null;
 const termsVersion=text(value.termsVersion,64),termsText=text(value.termsText,4000);
 if(value.version!==1||!Number.isSafeInteger(value.serviceItemId)||Number(value.serviceItemId)<=0||!Number.isInteger(value.rateBps)||Number(value.rateBps)<0||Number(value.rateBps)>10000||value.basis!=='BASIC_FREIGHT'||value.rounding!=='TWD_HALF_UP'||!termsVersion||!termsText)return null;
 return {version:1,serviceItemId:Number(value.serviceItemId),rateBps:Number(value.rateBps),basis:'BASIC_FREIGHT',rounding:'TWD_HALF_UP',termsVersion,termsText};
}
function unwrap(raw:unknown):unknown {let value=raw;const row=record(value);if(row&&'value'in row)value=row.value;if(typeof value==='string'){try{return JSON.parse(value);}catch{return null;}}return value;}
export function readTransportProtectionConfig(raw:unknown):TransportProtectionConfig|null{return parseConfig(unwrap(raw));}
export function reservedProtectionServiceId(raw:unknown):number|null {const value=record(unwrap(raw));return value&&Number.isSafeInteger(value.serviceItemId)&&Number(value.serviceItemId)>0?Number(value.serviceItemId):null;}
export function readTransportProtectionSelection(raw:unknown):TransportProtectionSelection|null {
 const value=record(raw);if(!value||!exactKeys(value,['kind','config'])||value.kind!=='TRANSPORT_PROTECTION_V1')return null;
 const config=parseConfig(value.config);return config?{kind:'TRANSPORT_PROTECTION_V1',config}:null;
}
export function protectionFeeCents(baseMoneyCents:number,rateBps:number):number {
 if(!Number.isSafeInteger(baseMoneyCents)||baseMoneyCents<0||!Number.isInteger(rateBps)||rateBps<0||rateBps>10000)throw new Error('運輸保障計費資料無效');
 // Integer cents × basis points. Round the fee once to whole TWD, half up.
 const divisor=BigInt(1000000),wholeTwd=(BigInt(baseMoneyCents)*BigInt(rateBps)+divisor/BigInt(2))/divisor,cents=wholeTwd*BigInt(100);
 if(cents>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('運輸保障費超出可計算範圍');return Number(cents);
}
export function buildTransportProtectionSnapshot(selection:TransportProtectionSelection,name:string,basicFreight:number):TransportProtectionSnapshot {
 const selected=readTransportProtectionSelection(selection),label=text(name,128);
 if(!selected||!label)throw new Error('運輸保障選取資料無效');
 if(typeof basicFreight!=='number'||!Number.isFinite(basicFreight)||basicFreight<0)throw new Error('純基本運費尚未確認，不能計算運輸保障');
 const baseMoneyCents=Math.round(basicFreight*100);
 if(!Number.isSafeInteger(baseMoneyCents)||Math.abs(baseMoneyCents/100-basicFreight)>0.000001)throw new Error('純基本運費精度待核對');
 return {...selected,name:label,baseMoneyCents,feeMoneyCents:protectionFeeCents(baseMoneyCents,selected.config.rateBps)};
}
export function readTransportProtectionSnapshot(raw:unknown):TransportProtectionSnapshot|null {
 const value=record(raw);if(!value||!exactKeys(value,['kind','config','name','baseMoneyCents','feeMoneyCents']))return null;
 const selected=readTransportProtectionSelection({kind:value.kind,config:value.config}),name=text(value.name,128);
 if(!selected||!name||!Number.isSafeInteger(value.baseMoneyCents)||Number(value.baseMoneyCents)<0||!Number.isSafeInteger(value.feeMoneyCents)||Number(value.feeMoneyCents)<0)return null;
 try{if(value.feeMoneyCents!==protectionFeeCents(Number(value.baseMoneyCents),selected.config.rateBps))return null;}catch{return null;}
 return {...selected,name,baseMoneyCents:Number(value.baseMoneyCents),feeMoneyCents:Number(value.feeMoneyCents)};
}
export function protectionFeeLabel(snapshot:TransportProtectionSnapshot):string {
 const name=snapshot.name==='運輸保障'?snapshot.name:snapshot.name+'・運輸保障';
 return `${name}（基本運費 ${snapshot.baseMoneyCents/100} × ${snapshot.config.rateBps/100}%）`;
}
