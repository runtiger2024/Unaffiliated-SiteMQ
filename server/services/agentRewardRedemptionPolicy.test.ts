import {describe,it,expect} from 'vitest';
import {assertAgentRewardRedemptionPolicy} from './agentRewardRedemptionPolicy';
import {validatePointsConfig} from './shipmentPointsMath';
const policy=validatePointsConfig({points_to_cash_rate:1,max_redeem_percent:0.2});
const input={grossAmount:'1000.00',netAmount:'800.00',pointQty:200,moneyCents:20000,availablePointQty:500};
describe('new reward redemption obeys original exact points policy, no wallet IO',()=>{
 it('accepts exactly 20% at one point per TWD',()=>{expect(()=>assertAgentRewardRedemptionPolicy(input,policy)).not.toThrow();});
 it('rejects 201 points rather than silently clamping and debiting all',()=>{expect(()=>assertAgentRewardRedemptionPolicy({...input,netAmount:'799.00',pointQty:201,moneyCents:20100},policy)).toThrow('REWARD_POINTS_POLICY_LIMIT_OR_VALUE_MISMATCH');});
 it('rejects unavailable or reserved points',()=>{expect(()=>assertAgentRewardRedemptionPolicy({...input,availablePointQty:199},policy)).toThrow();});
 it('rejects zero cap and preserves ordinary config authority',()=>{expect(()=>assertAgentRewardRedemptionPolicy(input,validatePointsConfig({points_to_cash_rate:1,max_redeem_percent:0}))).toThrow();});
 it('rejects inconsistent point money value',()=>{expect(()=>assertAgentRewardRedemptionPolicy({...input,moneyCents:19900,netAmount:'801.00'},policy)).toThrow();});
 it('floors fractional cap without adding one point',()=>{expect(()=>assertAgentRewardRedemptionPolicy({...input,grossAmount:'1004.00',netAmount:'804.00'},policy)).not.toThrow();expect(()=>assertAgentRewardRedemptionPolicy({...input,grossAmount:'1004.00',netAmount:'803.00',pointQty:201,moneyCents:20100},policy)).toThrow();});
 it('preserves the original unsupported REAL-storage precision refusal',()=>{expect(()=>assertAgentRewardRedemptionPolicy({...input,grossAmount:'1004.99',netAmount:'804.99'},policy)).toThrow('POINTS_STORAGE_PRECISION_UNSUPPORTED');});
 it.each([0,-1,1.5,Number.MAX_SAFE_INTEGER+1])('refuses invalid point quantity %s',pointQty=>{expect(()=>assertAgentRewardRedemptionPolicy({...input,pointQty},policy)).toThrow();});
});
