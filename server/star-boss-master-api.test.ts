import { beforeEach, describe, expect, it, vi } from 'vitest';
const io=vi.hoisted(()=>({value:undefined as unknown,work:vi.fn()}));
vi.mock('./db',()=>({getSettingByKey:async()=>({value:io.value}),getUserPermissions:async()=>[]}));
import {router} from './_core/trpc';
import {newMemberFeatureProcedure} from './services/newClientFeatureAccess';
const ctx={user:{id:1,role:'user',email:null},req:{headers:{}},res:{}} as any;
beforeEach(()=>{io.value=undefined;io.work.mockReset();});
describe('real new member API master gate without private runtime startup',()=>{
  it.each([false,'true',undefined])('master %j stops three entry procedures even with all child and readiness flags true',async master=>{
    io.value={agentSubscriptionEnabled:master,agentSubscriptionsEnabled:true,agentLeaderboardEnabled:true,agentWithdrawalEnabled:true,agentSubscriptionFinancialStageApproved:true,agentSubscriptionSchemaVersion:1,agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1,agentRewardBusinessBridgeApproved:true};
    for(const key of ['agentSubscriptionEnabled','agentLeaderboardEnabled','agentWithdrawalEnabled'] as const){
      const api=router({q:newMemberFeatureProcedure(key).query(()=>io.work())}).createCaller(ctx);
      await expect(api.q()).rejects.toMatchObject({code:'FORBIDDEN'});
    }
    expect(io.work).not.toHaveBeenCalled();
  });
  it('single master ON plus enabled child still reaches independent original business blocker instead of bypassing it',async()=>{
    io.value={agentSubscriptionEnabled:true,agentWithdrawalEnabled:true};
    const api=router({q:newMemberFeatureProcedure('agentWithdrawalEnabled').query(()=>{throw Error('ORIGINAL_FINANCIAL_PROVIDER_BLOCKER');})}).createCaller(ctx);
    await expect(api.q()).rejects.toThrow('ORIGINAL_FINANCIAL_PROVIDER_BLOCKER');
  });
});
