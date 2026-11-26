import {TRPCError} from '@trpc/server';
import {unitsDecimal} from '../../shared/mallV397Pricing';
import {calculatePointsRedemption,type PointsConfig} from './shipmentPointsMath';

/** New reward points use the original ordinary-points redemption policy, without touching a wallet.
 * A cap-clamped or differently priced request must be reconfirmed, never silently debited in full. */
export function assertAgentRewardRedemptionPolicy(input:{grossAmount:string;netAmount:string;pointQty:number;moneyCents:number;availablePointQty:number},config:PointsConfig):void{
 const fail=():never=>{throw new TRPCError({code:'PRECONDITION_FAILED',message:'REWARD_POINTS_POLICY_LIMIT_OR_VALUE_MISMATCH'});};
 if(!Number.isSafeInteger(input.pointQty)||input.pointQty<1||!Number.isSafeInteger(input.moneyCents)||input.moneyCents<1||!Number.isSafeInteger(input.availablePointQty)||input.availablePointQty<0)fail();
 const calculated=calculatePointsRedemption(input.grossAmount,String(input.pointQty),String(input.availablePointQty),config);
 if(calculated.pointsUsed!==unitsDecimal(BigInt(input.pointQty)*BigInt(100),2)||calculated.pointsDiscount!==unitsDecimal(BigInt(input.moneyCents),2)||calculated.grossAmount!==input.grossAmount||calculated.netAmount!==input.netAmount)fail();
}
