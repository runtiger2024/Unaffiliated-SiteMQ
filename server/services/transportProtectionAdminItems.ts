import {TRPCError} from '@trpc/server';
import {getSettingByKey,listServiceItems} from '../db';
import {TRANSPORT_PROTECTION_SETTING,reservedProtectionServiceId} from '../../shared/transportProtectionService';
/** Existing service-items permission is unchanged. Metadata prevents a percentage item
 * being edited as a fixed charge, including when its member feature flag is off. */
export async function adminShipmentServiceItems(){
 const [items,setting]=await Promise.all([listServiceItems(),getSettingByKey(TRANSPORT_PROTECTION_SETTING)]);
 const id=reservedProtectionServiceId(setting);
 return items.map(item=>({...item,pricingBasis:item.id===id?'BASIC_FREIGHT_PERCENTAGE' as const:'FIXED' as const}));
}
export async function assertFixedServiceItemWrite(id:number|undefined):Promise<void>{
 if(id===undefined)return;
 const reserved=reservedProtectionServiceId(await getSettingByKey(TRANSPORT_PROTECTION_SETTING));
 if(id===reserved)throw new TRPCError({code:'BAD_REQUEST',message:'運輸保障請由保障設定調整，不可當作固定價格服務修改或刪除'});
}
